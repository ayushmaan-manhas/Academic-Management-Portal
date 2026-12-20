import type { ClientSession, Types } from 'mongoose';
import type {
  AdminStudent,
  Enrollment as EnrollmentView,
  MyProfile,
  StudentPhoto,
} from '@study-shack/shared';
import { AppError } from '../../lib/app-error.js';
import { BranchModel } from '../branches/branch.model.js';
import { UserModel, type User } from '../users/user.model.js';
import { enrollmentViewsFor } from './enrollment.service.js';
import { StudentModel, type Student } from './student.model.js';

// How student records are turned into what the API sends. Kept apart from the services
// so that the admin's side and the student's own side build the same shapes.

export type StoredStudent = Student & { _id: Types.ObjectId };
export type StoredUser = User & { _id: Types.ObjectId };

export const studentNotFound = (): AppError =>
  new AppError(404, 'STUDENT_NOT_FOUND', 'This student was not found.');

// Everyone to write to about a student: the student's own address and the parent's.
export function familyEmails(
  user: Pick<User, 'email'>,
  student: Pick<Student, 'parent'>,
): string[] {
  return [
    ...new Set(
      [user.email, student.parent.email].filter((email): email is string => Boolean(email)),
    ),
  ];
}

export function photoView(student: StoredStudent): StudentPhoto | null {
  if (!student.photo) return null;
  // The "v" part changes with each new photo. The file itself is found through the
  // student, so "v" only makes the address new, and browsers drop the old picture.
  const version = student.photo.key.split('/').pop()?.slice(0, 8) ?? '';
  return {
    url: `/files/students/${String(student._id)}/photo?v=${version}`,
    width: student.photo.width,
    height: student.photo.height,
  };
}

async function branchOf(
  branchId: Types.ObjectId,
  session?: ClientSession,
): Promise<{ id: string; name: string; city: string }> {
  const query = BranchModel.findById(branchId, { name: 1, 'address.city': 1 }).lean();
  const branch = await (session ? query.session(session) : query);
  return {
    id: String(branchId),
    name: branch?.name ?? 'A deleted branch',
    city: branch?.address.city ?? '',
  };
}

// The part of a record that the admin and the student both see.
async function recordOf(student: StoredStudent, user: StoredUser, session?: ClientSession) {
  return {
    id: String(student._id),
    username: user.username,
    name: user.name,
    status: user.status,
    admissionNo: student.admissionNo ?? null,
    branch: await branchOf(student.branchId, session),
    board: student.board,
    classLevel: student.classLevel,
    school: student.school,
    dateOfBirth: student.dateOfBirth,
    subjects: student.subjects,
    phone: user.phone ?? null,
    email: user.email ?? null,
    parent: {
      name: student.parent.name,
      relation: student.parent.relation,
      phone: student.parent.phone,
      email: student.parent.email ?? null,
    },
    address: {
      line1: student.address.line1,
      area: student.address.area,
      city: student.address.city,
      state: student.address.state,
      pincode: student.address.pincode,
    },
    photo: photoView(student),
  };
}

const monthlyTotalOf = (enrollments: ReadonlyArray<EnrollmentView>): number =>
  enrollments.filter((item) => item.isActive).reduce((sum, item) => sum + item.monthlyFee, 0);

export async function toAdminStudent(
  student: StoredStudent,
  user: StoredUser,
  session?: ClientSession,
): Promise<AdminStudent> {
  const enrollments =
    (await enrollmentViewsFor([student._id], session ? { session } : {})).get(
      String(student._id),
    ) ?? [];
  return {
    ...(await recordOf(student, user, session)),
    enrollments,
    monthlyTotal: monthlyTotalOf(enrollments),
    rejectReason: student.rejectReason ?? null,
    mustChangePassword: user.mustChangePassword,
    registeredAt: student.createdAt.toISOString(),
    approvedAt: student.approvedAt?.toISOString() ?? null,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
  };
}

// Reads a student with their login, or answers "not found".
export async function loadStudent(
  id: string,
  session?: ClientSession,
): Promise<{ student: StoredStudent; user: StoredUser }> {
  const studentQuery = StudentModel.findById(id).lean();
  const student = await (session ? studentQuery.session(session) : studentQuery);
  if (!student) throw studentNotFound();
  const userQuery = UserModel.findById(student.userId).lean();
  const user = await (session ? userQuery.session(session) : userQuery);
  if (!user) throw studentNotFound();
  return { student, user };
}

export async function loadAdminStudent(id: string, session?: ClientSession): Promise<AdminStudent> {
  const { student, user } = await loadStudent(id, session);
  return toAdminStudent(student, user, session);
}

export async function toMyProfile(student: StoredStudent, user: StoredUser): Promise<MyProfile> {
  const enrollments =
    (await enrollmentViewsFor([student._id], { activeOnly: true })).get(String(student._id)) ?? [];
  return {
    ...(await recordOf(student, user)),
    enrollments,
    monthlyTotal: monthlyTotalOf(enrollments),
  };
}
