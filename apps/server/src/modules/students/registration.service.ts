import type {
  AdminStudent,
  ApproveRegistrationInput,
  RegistrationInput,
  RejectRegistrationInput,
} from '@study-shack/shared';
import { getEnv } from '../../config/env.js';
import { enqueueEmail } from '../../jobs/queue.js';
import { AppError } from '../../lib/app-error.js';
import {
  registrationAdminEmail,
  registrationApprovedEmail,
  registrationReceivedEmail,
  registrationRejectedEmail,
} from '../../lib/mail/templates.js';
import { hashPassword } from '../../lib/password.js';
import { afterCommit, withTransaction } from '../../lib/with-transaction.js';
import { recordAudit } from '../audit/audit.service.js';
import { BranchModel } from '../branches/branch.model.js';
import type { Actor } from '../branches/branch.service.js';
import { resetStatsCache } from '../public/public.service.js';
import { UserModel } from '../users/user.model.js';
import {
  notifyAdmins,
  notifyUser,
  pushAdminCounts,
} from '../notifications/notification.service.js';
import { adminEmailAddresses } from '../users/user.service.js';
import { ensureAdmissionCounter, nextAdmissionNo } from './counter.model.js';
import { applyEnrollments } from './enrollment.service.js';
import { StudentModel } from './student.model.js';
import { familyEmails, loadStudent, studentNotFound, toAdminStudent } from './student.views.js';

// Registration from the website, and the admin's answer to it.

// MongoDB's "a unique index already has this value" error.
export function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

export const usernameTaken = (): AppError =>
  new AppError(409, 'USERNAME_TAKEN', 'That username is already taken. Choose another.', {
    username: ['That username is already taken. Choose another.'],
  });

export async function isUsernameAvailable(username: string): Promise<boolean> {
  return !(await UserModel.exists({ username }));
}

// A visitor registers a student. The account is created at once, but as "pending":
// it cannot sign in until the admin approves it.
export async function register(input: RegistrationInput): Promise<void> {
  // A program that filled the hidden field is told "thank you" and nothing is saved.
  if (input.website) return;

  const branch = await BranchModel.findOne({ _id: input.branchId, isActive: true }).lean();
  if (!branch) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', {
      branchId: ['Choose a branch from the list.'],
    });
  }
  if (!(await isUsernameAvailable(input.username))) throw usernameTaken();

  const [passwordHash, adminEmails] = await Promise.all([
    hashPassword(input.password),
    adminEmailAddresses(),
  ]);
  const webOrigin = getEnv().WEB_ORIGIN;

  try {
    await withTransaction(async (session) => {
      const [user] = await UserModel.create(
        [
          {
            role: 'student',
            username: input.username,
            passwordHash,
            name: input.name,
            email: input.email ?? null,
            phone: input.phone ?? null,
            status: 'pending',
          },
        ],
        { session },
      );
      if (!user) throw new Error('The account was not created.');
      const [student] = await StudentModel.create(
        [
          {
            userId: user._id,
            branchId: branch._id,
            board: input.board,
            classLevel: input.classLevel,
            school: input.school,
            dateOfBirth: input.dateOfBirth,
            subjects: input.subjects,
            address: input.address,
            parent: { ...input.parent, email: input.parent.email ?? null },
          },
        ],
        { session },
      );
      if (!student) throw new Error('The student record was not created.');

      const to = familyEmails(user, student);
      if (to.length > 0) {
        await enqueueEmail(
          registrationReceivedEmail({
            to,
            studentName: input.name,
            username: input.username,
            branchName: branch.name,
          }),
          session,
        );
      }
      await notifyAdmins(
        {
          event: 'registration.received',
          title: 'New registration',
          body: `${input.name} (${input.board}, class ${input.classLevel}) registered for ${branch.name}.`,
          link: `/admin/students/${student.id}`,
        },
        session,
      );
      if (adminEmails.length > 0) {
        await enqueueEmail(
          registrationAdminEmail({
            to: adminEmails,
            studentName: input.name,
            board: input.board,
            classLevel: input.classLevel,
            branchName: branch.name,
            parentName: input.parent.name,
            parentPhone: input.parent.phone,
            link: `${webOrigin}/admin/students/${student.id}`,
          }),
          session,
        );
      }
    });
  } catch (error) {
    // Two people asked for the same username at the same moment; the unique index
    // let only one through.
    if (isDuplicateKeyError(error)) throw usernameTaken();
    throw error;
  }
}

// Approves a registration: the account becomes active, the student gets an admission
// number, and any courses given are assigned, all in one step.
export async function approveRegistration(
  id: string,
  input: ApproveRegistrationInput,
  actor: Actor,
): Promise<AdminStudent> {
  const now = new Date();
  await ensureAdmissionCounter(now);
  const signInLink = `${getEnv().WEB_ORIGIN}/sign-in`;

  const approved = await withTransaction(async (session) => {
    const { student, user } = await loadStudent(id, session);
    // Checking the status and changing it are one step, so a registration cannot be
    // approved twice, even by two clicks at the same moment.
    const activeUser = await UserModel.findOneAndUpdate(
      { _id: user._id, status: { $in: ['pending', 'rejected'] } },
      { $set: { status: 'active' } },
      { returnDocument: 'after', session },
    ).lean();
    if (!activeUser) {
      throw new AppError(409, 'INVALID_STATE', 'This registration has already been approved.');
    }

    const admissionNo = student.admissionNo ?? (await nextAdmissionNo(session, now));
    const approvedStudent = await StudentModel.findByIdAndUpdate(
      id,
      { $set: { admissionNo, approvedAt: now, approvedBy: actor.id, rejectReason: null } },
      { returnDocument: 'after', session },
    ).lean();
    if (!approvedStudent) throw studentNotFound();

    const changes = await applyEnrollments(approvedStudent, input.enrollments, session, now);
    const branch = await BranchModel.findById(approvedStudent.branchId, { name: 1 })
      .session(session)
      .lean();

    await recordAudit(
      {
        actorId: actor.id,
        action: 'registration.approved',
        entity: 'student',
        entityId: id,
        summary:
          changes.added.length > 0
            ? `Approved ${activeUser.name}'s registration as ${admissionNo}, with ${changes.added.join(', ')}.`
            : `Approved ${activeUser.name}'s registration as ${admissionNo}.`,
        ip: actor.ip,
      },
      session,
    );

    const to = familyEmails(activeUser, approvedStudent);
    if (to.length > 0) {
      await enqueueEmail(
        registrationApprovedEmail({
          to,
          studentName: activeUser.name,
          username: activeUser.username,
          admissionNo,
          branchName: branch?.name ?? 'The Study Shack',
          courses: changes.added,
          signInLink,
        }),
        session,
      );
    }
    await notifyUser(
      activeUser,
      {
        event: 'registration.approved',
        title: 'Welcome to The Study Shack',
        body: `Your registration is approved. Your admission number is ${admissionNo}.`,
        link: '/student',
      },
      session,
    );
    // One registration fewer is waiting: the admin's menu shows the new number.
    afterCommit(session, pushAdminCounts);
    return toAdminStudent(approvedStudent, activeUser, session);
  });
  resetStatsCache();
  return approved;
}

export async function rejectRegistration(
  id: string,
  input: RejectRegistrationInput,
  actor: Actor,
): Promise<AdminStudent> {
  const contactLink = `${getEnv().WEB_ORIGIN}/contact`;

  return withTransaction(async (session) => {
    const { student, user } = await loadStudent(id, session);
    const rejectedUser = await UserModel.findOneAndUpdate(
      { _id: user._id, status: 'pending' },
      { $set: { status: 'rejected' } },
      { returnDocument: 'after', session },
    ).lean();
    if (!rejectedUser) {
      throw new AppError(
        409,
        'INVALID_STATE',
        user.status === 'rejected'
          ? 'This registration has already been rejected.'
          : 'This registration has already been approved. To stop the student signing in, disable the account.',
      );
    }
    const rejectedStudent = await StudentModel.findByIdAndUpdate(
      id,
      { $set: { rejectReason: input.reason } },
      { returnDocument: 'after', session },
    ).lean();
    if (!rejectedStudent) throw studentNotFound();

    await recordAudit(
      {
        actorId: actor.id,
        action: 'registration.rejected',
        entity: 'student',
        entityId: id,
        summary: `Rejected ${rejectedUser.name}'s registration: ${input.reason}`,
        ip: actor.ip,
      },
      session,
    );

    const to = familyEmails(rejectedUser, student);
    if (to.length > 0) {
      await enqueueEmail(
        registrationRejectedEmail({
          to,
          studentName: rejectedUser.name,
          reason: input.reason,
          contactLink,
        }),
        session,
      );
    }
    afterCommit(session, pushAdminCounts);
    return toAdminStudent(rejectedStudent, rejectedUser, session);
  });
}
