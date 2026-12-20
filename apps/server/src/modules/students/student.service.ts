import { access } from 'node:fs/promises';
import { Types, type ClientSession, type PipelineStage } from 'mongoose';
import {
  REGISTRATION_STATUSES,
  STUDENT_LIST_STATUSES,
  type AdminResetPasswordInput,
  type AdminStudent,
  type AdminStudentCreateInput,
  type AdminStudentListQuery,
  type AdminStudentRow,
  type AdminStudentUpdateInput,
  type CreatedStudent,
  type EnrollmentsInput,
  type RegistrationCount,
  type RegistrationListQuery,
  type TemporaryPassword,
  type UserRole,
  type UserStatus,
} from '@study-shack/shared';
import { getEnv } from '../../config/env.js';
import { enqueueEmail } from '../../jobs/queue.js';
import type { PageMeta } from '../../lib/api-response.js';
import { AppError } from '../../lib/app-error.js';
import { deletePrivateFile, privateFilePath, savePrivateFile } from '../../lib/files.js';
import { processImage } from '../../lib/images.js';
import { temporaryPasswordEmail } from '../../lib/mail/templates.js';
import { generateTemporaryPassword, hashPassword } from '../../lib/password.js';
import { containsPattern, exactPattern } from '../../lib/search.js';
import { afterCommit, withTransaction } from '../../lib/with-transaction.js';
import { realtime } from '../../realtime/hub.js';
import { recordAudit } from '../audit/audit.service.js';
import { SessionModel } from '../auth/session.model.js';
import { BranchModel } from '../branches/branch.model.js';
import type { Actor } from '../branches/branch.service.js';
import { resetStatsCache } from '../public/public.service.js';
import { UserModel } from '../users/user.model.js';
import { ensureAdmissionCounter, nextAdmissionNo } from './counter.model.js';
import { EnrollmentModel } from './enrollment.model.js';
import {
  applyEnrollments,
  describeChanges,
  moveEnrollmentsToBranch,
} from './enrollment.service.js';
import { isDuplicateKeyError, isUsernameAvailable, usernameTaken } from './registration.service.js';
import { StudentModel } from './student.model.js';
import {
  familyEmails,
  loadAdminStudent,
  loadStudent,
  studentNotFound,
  toAdminStudent,
  type StoredStudent,
  type StoredUser,
} from './student.views.js';

// The admin's side of students: the lists, adding and editing a student, their courses
// and fees, and their account (password reset, disable, photo).

// ---------- Lists ----------

interface ListOptions {
  statuses: ReadonlyArray<UserStatus>;
  // "name" for the students list; "oldest" for the queue, so nobody waits longest unseen.
  order: 'name' | 'oldest';
  page: number;
  limit: number;
  q?: string | undefined;
  branchId?: string | undefined;
  courseId?: string | undefined;
  board?: string | undefined;
  classLevel?: string | undefined;
}

type Joined = StoredStudent & { user: StoredUser };

async function listRows(
  options: ListOptions,
): Promise<{ items: AdminStudentRow[]; meta: PageMeta }> {
  const studentMatch: Record<string, unknown> = {};
  if (options.branchId) studentMatch.branchId = new Types.ObjectId(options.branchId);
  if (options.board) studentMatch.board = exactPattern(options.board);
  if (options.classLevel) studentMatch.classLevel = options.classLevel;
  if (options.courseId) {
    const enrolled = await EnrollmentModel.distinct('studentId', {
      courseId: options.courseId,
      isActive: true,
    });
    studentMatch._id = { $in: enrolled };
  }

  const joinedMatch: Record<string, unknown> = { 'user.status': { $in: options.statuses } };
  if (options.q) {
    const pattern = containsPattern(options.q);
    joinedMatch.$or = [
      { 'user.name': pattern },
      { 'user.username': pattern },
      { admissionNo: pattern },
      { 'parent.name': pattern },
      { 'parent.phone': pattern },
    ];
  }

  // A student's name and status are on their login, in another collection. $lookup
  // brings each student's login alongside, so one query can filter and sort on both.
  const pipeline: PipelineStage[] = [
    { $match: studentMatch },
    {
      $lookup: {
        from: UserModel.collection.name,
        localField: 'userId',
        foreignField: '_id',
        as: 'user',
      },
    },
    { $unwind: '$user' },
    { $match: joinedMatch },
    { $sort: options.order === 'name' ? { 'user.name': 1, _id: 1 } : { createdAt: 1, _id: 1 } },
    {
      $facet: {
        rows: [{ $skip: (options.page - 1) * options.limit }, { $limit: options.limit }],
        total: [{ $count: 'count' }],
      },
    },
  ];
  const [result] = await StudentModel.aggregate<{ rows: Joined[]; total: { count: number }[] }>(
    pipeline,
  ).collation({ locale: 'en', strength: 2 });
  const rows = result?.rows ?? [];
  const total = result?.total[0]?.count ?? 0;

  const studentIds = rows.map((row) => row._id);
  const [branches, fees] = await Promise.all([
    BranchModel.find(
      { _id: { $in: rows.map((row) => row.branchId) } },
      { name: 1, 'address.city': 1 },
    ).lean(),
    // For each student on this page: how many courses they are in, and the monthly sum.
    EnrollmentModel.aggregate<{ _id: Types.ObjectId; count: number; total: number }>([
      { $match: { studentId: { $in: studentIds }, isActive: true } },
      { $group: { _id: '$studentId', count: { $sum: 1 }, total: { $sum: '$monthlyFee' } } },
    ]),
  ]);
  const branchById = new Map(branches.map((branch) => [String(branch._id), branch]));
  const feesByStudent = new Map(fees.map((entry) => [String(entry._id), entry]));

  return {
    items: rows.map((row) => {
      const branch = branchById.get(String(row.branchId));
      const fee = feesByStudent.get(String(row._id));
      return {
        id: String(row._id),
        username: row.user.username,
        name: row.user.name,
        status: row.user.status,
        admissionNo: row.admissionNo ?? null,
        branch: {
          id: String(row.branchId),
          name: branch?.name ?? 'A deleted branch',
          city: branch?.address.city ?? '',
        },
        board: row.board,
        classLevel: row.classLevel,
        parent: { name: row.parent.name, phone: row.parent.phone },
        courseCount: fee?.count ?? 0,
        monthlyTotal: fee?.total ?? 0,
        registeredAt: row.createdAt.toISOString(),
      };
    }),
    meta: { page: options.page, limit: options.limit, total },
  };
}

// Students who have been let in: active and disabled accounts.
export function listStudents(
  query: AdminStudentListQuery,
): Promise<{ items: AdminStudentRow[]; meta: PageMeta }> {
  return listRows({
    ...query,
    statuses: query.status ? [query.status] : STUDENT_LIST_STATUSES,
    order: 'name',
  });
}

// Registrations waiting for an answer, or already rejected.
export function listRegistrations(
  query: RegistrationListQuery,
): Promise<{ items: AdminStudentRow[]; meta: PageMeta }> {
  return listRows({
    page: query.page,
    limit: query.limit,
    statuses: [query.status],
    order: 'oldest',
  });
}

export async function countRegistrations(): Promise<RegistrationCount> {
  return {
    pending: await UserModel.countDocuments({ role: 'student', status: REGISTRATION_STATUSES[0] }),
  };
}

export function getStudent(id: string): Promise<AdminStudent> {
  return loadAdminStudent(id);
}

// ---------- Adding and editing ----------

async function assertBranchExists(branchId: string): Promise<void> {
  if (!(await BranchModel.exists({ _id: branchId }))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', {
      branchId: ['Choose a branch from the list.'],
    });
  }
}

async function revokeSessions(
  userId: Types.ObjectId,
  now: Date,
  session: ClientSession,
): Promise<void> {
  await SessionModel.updateMany({ userId, revokedAt: null }, { revokedAt: now }, { session });
}

// The admin adds a student. The account is active at once, with a temporary password
// that the student must replace at their first sign-in.
export async function createStudent(
  input: AdminStudentCreateInput,
  actor: Actor,
): Promise<CreatedStudent> {
  await assertBranchExists(input.branchId);
  if (!(await isUsernameAvailable(input.username))) throw usernameTaken();

  const now = new Date();
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  await ensureAdmissionCounter(now);
  const signInLink = `${getEnv().WEB_ORIGIN}/sign-in`;

  try {
    const created = await withTransaction(async (session) => {
      const [user] = await UserModel.create(
        [
          {
            role: 'student',
            username: input.username,
            passwordHash,
            name: input.name,
            email: input.email ?? null,
            phone: input.phone ?? null,
            status: 'active',
            mustChangePassword: true,
          },
        ],
        { session },
      );
      if (!user) throw new Error('The account was not created.');
      const admissionNo = await nextAdmissionNo(session, now);
      const [student] = await StudentModel.create(
        [
          {
            userId: user._id,
            branchId: input.branchId,
            admissionNo,
            board: input.board,
            classLevel: input.classLevel,
            school: input.school,
            dateOfBirth: input.dateOfBirth,
            subjects: input.subjects,
            address: input.address,
            parent: { ...input.parent, email: input.parent.email ?? null },
            approvedAt: now,
            approvedBy: actor.id,
          },
        ],
        { session },
      );
      if (!student) throw new Error('The student record was not created.');

      await recordAudit(
        {
          actorId: actor.id,
          action: 'student.created',
          entity: 'student',
          entityId: student.id,
          summary: `Added the student ${input.name} as ${admissionNo}.`,
          ip: actor.ip,
        },
        session,
      );

      const emailedTo = input.emailPassword ? familyEmails(user, student) : [];
      if (emailedTo.length > 0) {
        await enqueueEmail(
          temporaryPasswordEmail({
            to: emailedTo,
            studentName: input.name,
            username: input.username,
            temporaryPassword,
            kind: 'added',
            signInLink,
          }),
          session,
        );
      }
      return {
        student: await toAdminStudent(student.toObject(), user.toObject(), session),
        emailedTo,
      };
    });
    resetStatsCache();
    return { ...created, temporaryPassword };
  } catch (error) {
    if (isDuplicateKeyError(error)) throw usernameTaken();
    throw error;
  }
}

export async function updateStudent(
  id: string,
  input: AdminStudentUpdateInput,
  actor: Actor,
): Promise<AdminStudent> {
  await assertBranchExists(input.branchId);

  return withTransaction(async (session) => {
    const { student } = await loadStudent(id, session);
    const user = await UserModel.findByIdAndUpdate(
      student.userId,
      { $set: { name: input.name, email: input.email ?? null, phone: input.phone ?? null } },
      { returnDocument: 'after', session },
    ).lean();
    const updated = await StudentModel.findByIdAndUpdate(
      id,
      {
        $set: {
          branchId: input.branchId,
          board: input.board,
          classLevel: input.classLevel,
          school: input.school,
          dateOfBirth: input.dateOfBirth,
          subjects: input.subjects,
          address: input.address,
          parent: { ...input.parent, email: input.parent.email ?? null },
        },
      },
      { returnDocument: 'after', session },
    ).lean();
    if (!user || !updated) throw studentNotFound();

    const moved = String(student.branchId) !== input.branchId;
    if (moved) await moveEnrollmentsToBranch(updated._id, input.branchId, session);

    await recordAudit(
      {
        actorId: actor.id,
        action: 'student.updated',
        entity: 'student',
        entityId: id,
        summary: moved
          ? `Edited the student ${user.name} and moved them to another branch.`
          : `Edited the student ${user.name}.`,
        ip: actor.ip,
      },
      session,
    );
    return toAdminStudent(updated, user, session);
  });
}

// ---------- Courses and fees ----------

export async function setStudentEnrollments(
  id: string,
  input: EnrollmentsInput,
  actor: Actor,
): Promise<AdminStudent> {
  return withTransaction(async (session) => {
    const { student, user } = await loadStudent(id, session);
    if (user.status === 'pending' || user.status === 'rejected') {
      throw new AppError(
        409,
        'INVALID_STATE',
        'Approve the registration first. Courses can be given in the same step.',
      );
    }
    const changes = await applyEnrollments(student, input.enrollments, session);
    const described = describeChanges(changes);
    if (described) {
      await recordAudit(
        {
          actorId: actor.id,
          action: 'student.enrollments_changed',
          entity: 'student',
          entityId: id,
          summary: `Changed ${user.name}'s courses: ${described}.`,
          ip: actor.ip,
        },
        session,
      );
    }
    return toAdminStudent(student, user, session);
  });
}

// ---------- The account ----------

// Gives the student a new temporary password and signs every device out. Only its hash
// is stored, so this response is the one time the password can be read.
export async function resetStudentPassword(
  id: string,
  input: AdminResetPasswordInput,
  actor: Actor,
): Promise<TemporaryPassword> {
  const temporaryPassword = generateTemporaryPassword();
  const passwordHash = await hashPassword(temporaryPassword);
  const now = new Date();
  const signInLink = `${getEnv().WEB_ORIGIN}/sign-in`;

  const emailedTo = await withTransaction(async (session) => {
    const { student, user } = await loadStudent(id, session);
    if (user.status === 'pending' || user.status === 'rejected') {
      throw new AppError(
        409,
        'INVALID_STATE',
        'This registration has not been approved, so there is no password to reset.',
      );
    }
    await UserModel.updateOne(
      { _id: user._id },
      {
        $set: {
          passwordHash,
          mustChangePassword: true,
          // Access tokens issued before this moment stop being accepted (see requireAuth).
          // Token times are whole seconds, so the moment is the start of the next second:
          // a token issued earlier in this very second must stop too.
          passwordChangedAt: new Date((Math.floor(now.getTime() / 1000) + 1) * 1000),
          failedLogins: 0,
          lockedUntil: null,
        },
      },
      { session },
    );
    await revokeSessions(user._id, now, session);
    afterCommit(session, () => realtime.disconnectUser(String(user._id)));
    await recordAudit(
      {
        actorId: actor.id,
        action: 'student.password_reset',
        entity: 'student',
        entityId: id,
        summary: `Reset ${user.name}'s password.`,
        ip: actor.ip,
      },
      session,
    );
    const to = input.emailPassword ? familyEmails(user, student) : [];
    if (to.length > 0) {
      await enqueueEmail(
        temporaryPasswordEmail({
          to,
          studentName: user.name,
          username: user.username,
          temporaryPassword,
          kind: 'reset',
          signInLink,
        }),
        session,
      );
    }
    return to;
  });
  return { temporaryPassword, emailedTo };
}

// Disabling stops the student signing in and signs every device out. Nothing is deleted.
export async function setStudentDisabled(
  id: string,
  disabled: boolean,
  actor: Actor,
): Promise<AdminStudent> {
  const now = new Date();
  const result = await withTransaction(async (session) => {
    const { student, user } = await loadStudent(id, session);
    const changed = await UserModel.findOneAndUpdate(
      { _id: user._id, status: disabled ? 'active' : 'disabled' },
      { $set: { status: disabled ? 'disabled' : 'active' } },
      { returnDocument: 'after', session },
    ).lean();
    if (!changed) {
      throw new AppError(
        409,
        'INVALID_STATE',
        user.status === 'pending' || user.status === 'rejected'
          ? 'This registration has not been approved yet.'
          : disabled
            ? 'This account is already disabled.'
            : 'This account is already active.',
      );
    }
    if (disabled) {
      await revokeSessions(user._id, now, session);
      // Their open tabs stop hearing news at once, not when the token runs out.
      afterCommit(session, () => realtime.disconnectUser(String(user._id)));
    }
    await recordAudit(
      {
        actorId: actor.id,
        action: disabled ? 'student.disabled' : 'student.enabled',
        entity: 'student',
        entityId: id,
        summary: disabled
          ? `Disabled ${changed.name}'s account.`
          : `Enabled ${changed.name}'s account again.`,
        ip: actor.ip,
      },
      session,
    );
    return toAdminStudent(student, changed, session);
  });
  resetStatsCache();
  return result;
}

// ---------- Photo ----------

// Profile photos sit in storage/private/students/.
const PHOTO_FOLDER = 'students';
const PHOTO_MAX_SIDE = 640;

// Sets a student's photo. `actor` is given when the admin does it, for the audit log;
// a student changing their own photo passes none.
export async function setStudentPhoto(
  studentId: string,
  file: Buffer | undefined,
  actor?: Actor,
): Promise<StoredStudent> {
  if (!file) throw new AppError(400, 'NO_FILES', 'Choose a photo to upload.');
  const image = await processImage(file, PHOTO_MAX_SIDE);
  const key = await savePrivateFile(PHOTO_FOLDER, 'webp', image.data);

  try {
    const before = await withTransaction(async (session) => {
      // The document as it was, so the old file can be removed afterwards.
      const previous = await StudentModel.findByIdAndUpdate(
        studentId,
        { $set: { photo: { key, width: image.width, height: image.height } } },
        { session },
      ).lean();
      if (!previous) throw studentNotFound();
      if (actor) {
        const user = await UserModel.findById(previous.userId, { name: 1 }).session(session).lean();
        await recordAudit(
          {
            actorId: actor.id,
            action: 'student.photo_changed',
            entity: 'student',
            entityId: studentId,
            summary: `Changed ${user?.name ?? 'a student'}'s photo.`,
            ip: actor.ip,
          },
          session,
        );
      }
      return previous;
    });
    if (before.photo) await deletePrivateFile(before.photo.key);
    return { ...before, photo: { key, width: image.width, height: image.height } };
  } catch (error) {
    // The database did not take the photo, so do not leave its file behind.
    await deletePrivateFile(key);
    throw error;
  }
}

export async function removeStudentPhoto(studentId: string, actor?: Actor): Promise<StoredStudent> {
  const before = await withTransaction(async (session) => {
    const previous = await StudentModel.findByIdAndUpdate(
      studentId,
      { $set: { photo: null } },
      { session },
    ).lean();
    if (!previous) throw studentNotFound();
    if (actor && previous.photo) {
      const user = await UserModel.findById(previous.userId, { name: 1 }).session(session).lean();
      await recordAudit(
        {
          actorId: actor.id,
          action: 'student.photo_removed',
          entity: 'student',
          entityId: studentId,
          summary: `Removed ${user?.name ?? 'a student'}'s photo.`,
          ip: actor.ip,
        },
        session,
      );
    }
    return previous;
  });
  if (before.photo) await deletePrivateFile(before.photo.key);
  return { ...before, photo: null };
}

export async function setStudentPhotoAsAdmin(
  id: string,
  file: Buffer | undefined,
  actor: Actor,
): Promise<AdminStudent> {
  await setStudentPhoto(id, file, actor);
  return loadAdminStudent(id);
}

export async function removeStudentPhotoAsAdmin(id: string, actor: Actor): Promise<AdminStudent> {
  await removeStudentPhoto(id, actor);
  return loadAdminStudent(id);
}

// Finds the file behind /files/students/:id/photo, after checking that the person
// asking may see it: the admin, or the student whose photo it is. Every refusal is the
// same "not found".
export async function findStudentPhoto(
  studentId: string,
  viewer: { id: string; role: UserRole },
): Promise<string> {
  const notFound = new AppError(404, 'FILE_NOT_FOUND', 'This file was not found.');
  const student = await StudentModel.findById(studentId, { userId: 1, photo: 1 }).lean();
  if (!student?.photo) throw notFound;
  if (viewer.role !== 'admin' && String(student.userId) !== viewer.id) throw notFound;

  const filePath = privateFilePath(student.photo.key);
  try {
    await access(filePath);
  } catch {
    throw notFound;
  }
  return filePath;
}
