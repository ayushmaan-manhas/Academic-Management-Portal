import type { ClientSession, Types } from 'mongoose';
import type { Enrollment as EnrollmentView } from '@study-shack/shared';
import { AppError } from '../../lib/app-error.js';
import { istDateOf } from '../../lib/dates.js';
import { formatInr } from '../../lib/money.js';
import { CourseModel } from '../courses/course.model.js';
import { EnrollmentModel, type Enrollment } from './enrollment.model.js';
import { StudentModel } from './student.model.js';

type StoredEnrollment = Enrollment & { _id: Types.ObjectId };

export interface DesiredEnrollment {
  courseId: string;
  // In paise.
  monthlyFee: number;
}

// What changed, in words, for the audit log and the approval email.
export interface EnrollmentChanges {
  // "CBSE-10-Mathematics (₹1,500 a month)"
  added: string[];
  ended: string[];
  // "CBSE-10-Mathematics (now ₹1,800 a month)"
  feeChanged: string[];
}

const feeText = (paise: number): string => `${formatInr(paise)} a month`;

// Makes the student's current courses match `desired`: new courses are added, courses
// left out are ended (kept, but no longer active), and changed fees are saved.
//
// Runs inside the caller's transaction, so a student is never left half-changed.
export async function applyEnrollments(
  student: { _id: Types.ObjectId; branchId: Types.ObjectId },
  desired: ReadonlyArray<DesiredEnrollment>,
  session: ClientSession,
  now: Date = new Date(),
): Promise<EnrollmentChanges> {
  const current = await EnrollmentModel.find({ studentId: student._id, isActive: true })
    .session(session)
    .lean();
  const currentByCourse = new Map(current.map((item) => [String(item.courseId), item]));

  const courseIds = [
    ...new Set([...desired.map((item) => item.courseId), ...currentByCourse.keys()]),
  ];
  const courses = await CourseModel.find({ _id: { $in: courseIds } }, { name: 1, status: 1 })
    .session(session)
    .lean();
  const courseById = new Map(courses.map((course) => [String(course._id), course]));
  const nameOf = (courseId: string): string => courseById.get(courseId)?.name ?? 'a deleted course';

  // Each problem is reported against its own row of the form.
  const fields: Record<string, string[]> = {};
  desired.forEach((item, index) => {
    const course = courseById.get(item.courseId);
    if (!course) {
      fields[`enrollments.${index}.courseId`] = ['This course no longer exists.'];
    } else if (course.status === 'archived' && !currentByCourse.has(item.courseId)) {
      // A student already in an archived course may stay; nobody new may join.
      fields[`enrollments.${index}.courseId`] = [
        `${course.name} is archived, so it cannot take new students.`,
      ];
    }
  });
  if (Object.keys(fields).length > 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', fields);
  }

  const today = istDateOf(now);
  const wanted = new Map(desired.map((item) => [item.courseId, item]));
  const changes: EnrollmentChanges = { added: [], ended: [], feeChanged: [] };

  const toEnd = current.filter((item) => !wanted.has(String(item.courseId)));
  if (toEnd.length > 0) {
    await EnrollmentModel.updateMany(
      { _id: { $in: toEnd.map((item) => item._id) } },
      { $set: { isActive: false, endDate: today } },
      { session },
    );
    changes.ended = toEnd.map((item) => nameOf(String(item.courseId)));
  }

  for (const item of desired) {
    const existing = currentByCourse.get(item.courseId);
    if (!existing) continue;
    if (existing.monthlyFee !== item.monthlyFee) {
      await EnrollmentModel.updateOne(
        { _id: existing._id },
        { $set: { monthlyFee: item.monthlyFee } },
        { session },
      );
      changes.feeChanged.push(`${nameOf(item.courseId)} (now ${feeText(item.monthlyFee)})`);
    }
  }

  const toAdd = desired.filter((item) => !currentByCourse.has(item.courseId));
  if (toAdd.length > 0) {
    await EnrollmentModel.create(
      toAdd.map((item) => ({
        studentId: student._id,
        courseId: item.courseId,
        branchId: student.branchId,
        monthlyFee: item.monthlyFee,
        startDate: today,
        isActive: true,
      })),
      // Several documents in one transaction must be saved in order.
      { session, ordered: true },
    );
    changes.added = toAdd.map((item) => `${nameOf(item.courseId)} (${feeText(item.monthlyFee)})`);
  }

  return changes;
}

// One sentence for the audit log: "added A; ended B; changed the fee of C".
export function describeChanges(changes: EnrollmentChanges): string | null {
  const parts = [
    changes.added.length > 0 ? `added ${changes.added.join(', ')}` : null,
    changes.ended.length > 0 ? `ended ${changes.ended.join(', ')}` : null,
    changes.feeChanged.length > 0 ? `changed the fee of ${changes.feeChanged.join(', ')}` : null,
  ].filter((part): part is string => part !== null);
  return parts.length > 0 ? parts.join('; ') : null;
}

// The enrollments of some students, as the API shows them: the current ones first,
// then the past ones, newest first.
export async function enrollmentViewsFor(
  studentIds: ReadonlyArray<Types.ObjectId>,
  options: { activeOnly?: boolean; session?: ClientSession } = {},
): Promise<Map<string, EnrollmentView[]>> {
  const query = EnrollmentModel.find({
    studentId: { $in: studentIds },
    ...(options.activeOnly ? { isActive: true } : {}),
  })
    .sort({ isActive: -1, createdAt: -1 })
    .lean();
  const enrollments: StoredEnrollment[] = await (options.session
    ? query.session(options.session)
    : query);

  const courseQuery = CourseModel.find(
    { _id: { $in: enrollments.map((item) => item.courseId) } },
    { name: 1 },
  ).lean();
  const courses = await (options.session ? courseQuery.session(options.session) : courseQuery);
  const names = new Map(courses.map((course) => [String(course._id), course.name]));

  const byStudent = new Map<string, EnrollmentView[]>();
  for (const item of enrollments) {
    const key = String(item.studentId);
    const list = byStudent.get(key) ?? [];
    list.push({
      id: String(item._id),
      courseId: String(item.courseId),
      courseName: names.get(String(item.courseId)) ?? 'A deleted course',
      monthlyFee: item.monthlyFee,
      startDate: item.startDate,
      endDate: item.endDate ?? null,
      isActive: item.isActive,
    });
    byStudent.set(key, list);
  }
  return byStudent;
}

// When a student moves to another branch, their current courses move with them.
export async function moveEnrollmentsToBranch(
  studentId: Types.ObjectId,
  branchId: Types.ObjectId | string,
  session: ClientSession,
): Promise<void> {
  await EnrollmentModel.updateMany(
    { studentId, isActive: true },
    { $set: { branchId } },
    { session },
  );
}

// May this login see this course's study material? Yes when its student is enrolled in
// the course right now and the course has not been archived.
//
// This one function answers for the list of items, for a single item and for every
// photo, so the three can never disagree.
export async function isEnrolledIn(
  userId: string,
  courseId: Types.ObjectId | string,
): Promise<boolean> {
  const student = await StudentModel.findOne({ userId }, { _id: 1 }).lean();
  if (!student) return false;
  const [enrollment, course] = await Promise.all([
    EnrollmentModel.exists({ studentId: student._id, courseId, isActive: true }),
    CourseModel.exists({ _id: courseId, status: 'active' }),
  ]);
  return Boolean(enrollment && course);
}

// Whether a course has (or ever had) students. Such a course keeps its history and
// can only be archived.
export async function courseHasEnrollments(courseId: string): Promise<boolean> {
  return Boolean(await EnrollmentModel.exists({ courseId }));
}
