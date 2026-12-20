import { Types, type ClientSession, type QueryFilter } from 'mongoose';
import {
  buildCourseName,
  courseNameKey,
  type AdminCourse,
  type AdminCourseListQuery,
  type CourseInput,
  type CourseSummary,
  type CoursesExploreQuery,
} from '@study-shack/shared';
import type { PageMeta } from '../../lib/api-response.js';
import { AppError } from '../../lib/app-error.js';
import { deletePrivateFile } from '../../lib/files.js';
import { withTransaction } from '../../lib/with-transaction.js';
import { recordAudit } from '../audit/audit.service.js';
import { BranchModel } from '../branches/branch.model.js';
import type { Actor } from '../branches/branch.service.js';
import { resetStatsCache } from '../public/public.service.js';
import { AttendanceModel } from '../attendance/attendance.model.js';
import { courseHasEnrollments } from '../students/enrollment.service.js';
import { CourseModel, type Course } from './course.model.js';
import { MaterialModel } from './material.model.js';

type StoredCourse = Course & { _id: Types.ObjectId };

const courseHasAttendance = async (courseId: string): Promise<boolean> =>
  (await AttendanceModel.exists({ courseId })) !== null;

const notFound = (): AppError =>
  new AppError(404, 'COURSE_NOT_FOUND', 'This course was not found.');

const alreadyExists = (name: string): AppError =>
  new AppError(409, 'COURSE_EXISTS', `There is already a course named ${name}.`, {
    subject: [`There is already a course named ${name}.`],
  });

// MongoDB's "a unique index already has this value" error.
function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Class "10" must come after class "9". As plain text "10" sorts before "2"; this
// setting ("collation") tells MongoDB to compare the digits as numbers.
const NUMERIC_ORDER = { locale: 'en', numericOrdering: true } as const;
const BY_NAME = { board: 1, classLevel: 1, subject: 1 } as const;

// ---------- Views ----------

interface BranchRef {
  id: string;
  slug: string;
  name: string;
  city: string;
  isActive: boolean;
}

// The branches named by a set of courses, read once and looked up by id.
async function branchesOf(courses: ReadonlyArray<StoredCourse>): Promise<Map<string, BranchRef>> {
  const ids = [...new Set(courses.flatMap((course) => course.branchIds.map(String)))];
  if (ids.length === 0) return new Map();
  const branches = await BranchModel.find(
    { _id: { $in: ids } },
    { slug: 1, name: 1, 'address.city': 1, isActive: 1 },
  ).lean();
  return new Map(
    branches.map((branch) => [
      String(branch._id),
      {
        id: String(branch._id),
        slug: branch.slug,
        name: branch.name,
        city: branch.address.city,
        isActive: branch.isActive,
      },
    ]),
  );
}

const byBranchName = (a: BranchRef, b: BranchRef): number =>
  a.city.localeCompare(b.city) || a.name.localeCompare(b.name);

async function materialCounts(
  courseIds: ReadonlyArray<Types.ObjectId>,
): Promise<Map<string, number>> {
  if (courseIds.length === 0) return new Map();
  const groups = await MaterialModel.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { courseId: { $in: courseIds } } },
    { $group: { _id: '$courseId', count: { $sum: 1 } } },
  ]);
  return new Map(groups.map((group) => [String(group._id), group.count]));
}

async function toAdminCourses(courses: ReadonlyArray<StoredCourse>): Promise<AdminCourse[]> {
  const [branches, counts] = await Promise.all([
    branchesOf(courses),
    materialCounts(courses.map((course) => course._id)),
  ]);
  return courses.map((course) => ({
    id: String(course._id),
    name: course.name,
    board: course.board,
    classLevel: course.classLevel,
    subject: course.subject,
    description: course.description,
    branches: course.branchIds
      .map((id) => branches.get(String(id)))
      .filter((branch): branch is BranchRef => branch !== undefined)
      .sort(byBranchName)
      .map(({ id, name, city, isActive }) => ({ id, name, city, isActive })),
    status: course.status,
    materialCount: counts.get(String(course._id)) ?? 0,
    createdAt: course.createdAt.toISOString(),
    updatedAt: course.updatedAt.toISOString(),
  }));
}

async function toAdminCourse(course: StoredCourse): Promise<AdminCourse> {
  const [view] = await toAdminCourses([course]);
  if (!view) throw notFound();
  return view;
}

// ---------- Public ----------

// Visitors see a course only while it is active and taught at a branch that is on the
// website. Each course lists just those branches.
async function toSummaries(courses: ReadonlyArray<StoredCourse>): Promise<CourseSummary[]> {
  const branches = await branchesOf(courses);
  return courses
    .map((course) => ({
      id: String(course._id),
      name: course.name,
      board: course.board,
      classLevel: course.classLevel,
      subject: course.subject,
      branches: course.branchIds
        .map((id) => branches.get(String(id)))
        .filter((branch): branch is BranchRef => branch?.isActive === true)
        .sort(byBranchName)
        .map(({ id, slug, name, city }) => ({ id, slug, name, city })),
    }))
    .filter((course) => course.branches.length > 0);
}

// Home's courses explorer.
export async function exploreCourses(query: CoursesExploreQuery): Promise<CourseSummary[]> {
  const filter: QueryFilter<Course> = { status: 'active' };
  // The filters ignore capital letters: ?board=cbse finds "CBSE".
  if (query.board) filter.board = new RegExp(`^${escapeRegex(query.board)}$`, 'i');
  if (query.classLevel) filter.classLevel = query.classLevel;
  const courses = await CourseModel.find(filter).collation(NUMERIC_ORDER).sort(BY_NAME).lean();
  return toSummaries(courses);
}

// The courses on one branch's page.
export async function listCoursesAtBranch(branchId: string): Promise<CourseSummary[]> {
  const courses = await CourseModel.find({ status: 'active', branchIds: branchId })
    .collation(NUMERIC_ORDER)
    .sort(BY_NAME)
    .lean();
  return toSummaries(courses);
}

// ---------- Admin: reading ----------

export async function listAdminCourses(
  query: AdminCourseListQuery,
): Promise<{ items: AdminCourse[]; meta: PageMeta }> {
  const filter: QueryFilter<Course> = {};
  if (query.status) filter.status = query.status;
  if (query.branchId) filter.branchIds = query.branchId;
  if (query.board) filter.board = new RegExp(`^${escapeRegex(query.board)}$`, 'i');
  if (query.classLevel) filter.classLevel = query.classLevel;
  if (query.q) filter.name = new RegExp(escapeRegex(query.q), 'i');

  const [courses, total] = await Promise.all([
    CourseModel.find(filter)
      .collation(NUMERIC_ORDER)
      .sort(BY_NAME)
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    CourseModel.countDocuments(filter),
  ]);
  return {
    items: await toAdminCourses(courses),
    meta: { page: query.page, limit: query.limit, total },
  };
}

export async function getAdminCourse(id: string): Promise<AdminCourse> {
  const course = await CourseModel.findById(id).lean();
  if (!course) throw notFound();
  return toAdminCourse(course);
}

// ---------- Admin: writing ----------

// Every id must be a real branch. A made-up id would otherwise sit in the course for good.
async function checkBranches(branchIds: ReadonlyArray<string>): Promise<void> {
  if (branchIds.length === 0) return;
  const found = await BranchModel.countDocuments({ _id: { $in: branchIds } });
  if (found !== branchIds.length) {
    throw new AppError(400, 'VALIDATION_ERROR', 'One of the branches no longer exists.', {
      branchIds: ['One of the branches no longer exists. Reload the page and choose again.'],
    });
  }
}

function fieldsFrom(input: CourseInput) {
  const name = buildCourseName(input.board, input.classLevel, input.subject);
  return {
    board: input.board,
    classLevel: input.classLevel,
    subject: input.subject,
    name,
    nameKey: courseNameKey(name),
    description: input.description,
    branchIds: input.branchIds.map((id) => new Types.ObjectId(id)),
  };
}

export async function createCourse(input: CourseInput, actor: Actor): Promise<AdminCourse> {
  await checkBranches(input.branchIds);
  const fields = fieldsFrom(input);

  // A friendly answer for the usual case. Two requests at the same moment could both
  // pass this check; the unique index below is what truly stops the second one.
  if (await CourseModel.exists({ nameKey: fields.nameKey })) throw alreadyExists(fields.name);

  try {
    const course = await withTransaction(async (session) => {
      const [created] = await CourseModel.create([fields], { session });
      if (!created) throw new Error('The course was not created.');
      await recordAudit(
        {
          actorId: actor.id,
          action: 'course.created',
          entity: 'course',
          entityId: created.id,
          summary: `Added the course ${fields.name}.`,
          ip: actor.ip,
        },
        session,
      );
      return created.toObject();
    });
    resetStatsCache();
    return await toAdminCourse(course);
  } catch (error) {
    if (isDuplicateKeyError(error)) throw alreadyExists(fields.name);
    throw error;
  }
}

export async function updateCourse(
  id: string,
  input: CourseInput,
  actor: Actor,
): Promise<AdminCourse> {
  await checkBranches(input.branchIds);
  const fields = fieldsFrom(input);
  if (await CourseModel.exists({ nameKey: fields.nameKey, _id: { $ne: id } })) {
    throw alreadyExists(fields.name);
  }

  try {
    const course = await withTransaction(async (session) => {
      const before = await CourseModel.findById(id, { name: 1 }, { session }).lean();
      if (!before) throw notFound();
      const updated = await CourseModel.findByIdAndUpdate(
        id,
        { $set: fields },
        { returnDocument: 'after', session },
      ).lean();
      if (!updated) throw notFound();
      await recordAudit(
        {
          actorId: actor.id,
          action: 'course.updated',
          entity: 'course',
          entityId: id,
          summary:
            before.name === updated.name
              ? `Edited the course ${updated.name}.`
              : `Renamed the course ${before.name} to ${updated.name}.`,
          ip: actor.ip,
        },
        session,
      );
      return updated;
    });
    resetStatsCache();
    return await toAdminCourse(course);
  } catch (error) {
    if (isDuplicateKeyError(error)) throw alreadyExists(fields.name);
    throw error;
  }
}

// active → archived, or back. The filter on the old status makes the change happen
// once: a second click finds nothing to change and is told so.
async function setStatus(id: string, to: Course['status'], actor: Actor): Promise<AdminCourse> {
  const from = to === 'archived' ? 'active' : 'archived';
  const course = await withTransaction(async (session) => {
    const updated = await CourseModel.findOneAndUpdate(
      { _id: id, status: from },
      { $set: { status: to } },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) {
      if (!(await CourseModel.exists({ _id: id }).session(session))) throw notFound();
      throw new AppError(
        409,
        'INVALID_STATE',
        to === 'archived' ? 'This course is already archived.' : 'This course is already active.',
      );
    }
    await recordAudit(
      {
        actorId: actor.id,
        action: to === 'archived' ? 'course.archived' : 'course.restored',
        entity: 'course',
        entityId: id,
        summary:
          to === 'archived'
            ? `Archived the course ${updated.name}.`
            : `Made the course ${updated.name} active again.`,
        ip: actor.ip,
      },
      session,
    );
    return updated;
  });
  resetStatsCache();
  return toAdminCourse(course);
}

export function archiveCourse(id: string, actor: Actor): Promise<AdminCourse> {
  return setStatus(id, 'archived', actor);
}

export function restoreCourse(id: string, actor: Actor): Promise<AdminCourse> {
  return setStatus(id, 'active', actor);
}

// Why a course may not be deleted, or null when it may.
//
// A course that students are (or were) enrolled in, or that has attendance, keeps its
// history and can only be archived.
async function reasonNotToDelete(id: string): Promise<string | null> {
  if (await courseHasEnrollments(id)) {
    return 'Students are, or have been, enrolled in this course, so it cannot be deleted. Archive it instead: that hides it and keeps its history.';
  }
  if (await courseHasAttendance(id)) {
    return 'Attendance has been marked for this course, so it cannot be deleted. Archive it instead: that hides it and keeps its history.';
  }
  return null;
}

// Deletes a course together with its study material and the material's photos.
export async function deleteCourse(id: string, actor: Actor): Promise<void> {
  const reason = await reasonNotToDelete(id);
  if (reason) throw new AppError(409, 'COURSE_IN_USE', reason);

  const imageKeys = await withTransaction(async (session) => {
    const removed = await CourseModel.findByIdAndDelete(id, { session }).lean();
    if (!removed) throw notFound();
    const materials = await MaterialModel.find({ courseId: id }, { images: 1 }, { session }).lean();
    await MaterialModel.deleteMany({ courseId: id }, { session });
    await recordAudit(
      {
        actorId: actor.id,
        action: 'course.deleted',
        entity: 'course',
        entityId: id,
        summary:
          materials.length === 0
            ? `Deleted the course ${removed.name}.`
            : `Deleted the course ${removed.name} and its ${materials.length} study material ${materials.length === 1 ? 'item' : 'items'}.`,
        ip: actor.ip,
      },
      session,
    );
    return materials.flatMap((material) => material.images.map((image) => image.key));
  });
  // Files are not part of the database transaction, so they go only after it succeeds.
  await Promise.all(imageKeys.map((key) => deletePrivateFile(key)));
  resetStatsCache();
}

// When a branch is deleted, no course may go on naming it. Called inside the branch's
// own transaction.
export async function removeBranchFromCourses(
  branchId: string,
  session: ClientSession,
): Promise<void> {
  await CourseModel.updateMany(
    { branchIds: branchId },
    { $pull: { branchIds: new Types.ObjectId(branchId) } },
    { session },
  );
}
