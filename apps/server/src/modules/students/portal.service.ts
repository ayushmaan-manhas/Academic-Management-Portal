import type { Types } from 'mongoose';
import type {
  Material as MaterialView,
  MaterialListQuery,
  MyCourse,
  MyProfile,
  MyProfileUpdateInput,
} from '@study-shack/shared';
import type { PageMeta } from '../../lib/api-response.js';
import { AppError } from '../../lib/app-error.js';
import { withTransaction } from '../../lib/with-transaction.js';
import { CourseModel } from '../courses/course.model.js';
import { MaterialModel } from '../courses/material.model.js';
import { listMaterials, toMaterialView } from '../courses/material.service.js';
import { UserModel } from '../users/user.model.js';
import { EnrollmentModel } from './enrollment.model.js';
import { isEnrolledIn } from './enrollment.service.js';
import { StudentModel } from './student.model.js';
import { removeStudentPhoto, setStudentPhoto } from './student.service.js';
import {
  studentNotFound,
  toMyProfile,
  type StoredStudent,
  type StoredUser,
} from './student.views.js';

// What a student sees and changes of their own record. Every function takes the user's
// id from the login (the access token), never from the request: a student cannot ask
// for someone else's record by changing an id in the address.

async function ownRecord(userId: string): Promise<{ student: StoredStudent; user: StoredUser }> {
  const [student, user] = await Promise.all([
    StudentModel.findOne({ userId }).lean(),
    UserModel.findById(userId).lean(),
  ]);
  if (!student || !user) throw studentNotFound();
  return { student, user };
}

export async function getMyProfile(userId: string): Promise<MyProfile> {
  const { student, user } = await ownRecord(userId);
  return toMyProfile(student, user);
}

// The contact details a family may change themselves. The schema has no field for the
// name, class, branch or courses, so those cannot be changed through here.
export async function updateMyProfile(
  userId: string,
  input: MyProfileUpdateInput,
): Promise<MyProfile> {
  // Emails from the academy and password reset links need an address to go to. A
  // record that has one must keep one. (A student the admin added without any email
  // can still change their other details.)
  const before = await ownRecord(userId);
  const hadEmail = Boolean(before.user.email ?? before.student.parent.email);
  if (hadEmail && !input.email && !input.parent.email) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', {
      'parent.email': [
        'Keep one email address, the parent’s or the student’s, so we can reach you.',
      ],
    });
  }

  return withTransaction(async (session) => {
    const user = await UserModel.findByIdAndUpdate(
      userId,
      { $set: { phone: input.phone ?? null, email: input.email ?? null } },
      { returnDocument: 'after', session },
    ).lean();
    const student = await StudentModel.findOneAndUpdate(
      { userId },
      {
        $set: {
          address: input.address,
          'parent.phone': input.parent.phone,
          'parent.email': input.parent.email ?? null,
        },
      },
      { returnDocument: 'after', session },
    ).lean();
    if (!user || !student) throw studentNotFound();
    return toMyProfile(student, user);
  });
}

export async function setMyPhoto(userId: string, file: Buffer | undefined): Promise<MyProfile> {
  const { student } = await ownRecord(userId);
  await setStudentPhoto(String(student._id), file);
  return getMyProfile(userId);
}

export async function removeMyPhoto(userId: string): Promise<MyProfile> {
  const { student } = await ownRecord(userId);
  await removeStudentPhoto(String(student._id));
  return getMyProfile(userId);
}

// ---------- Courses and study material ----------

const courseNotFound = (): AppError =>
  new AppError(404, 'COURSE_NOT_FOUND', 'This course was not found.');

// The student's current courses. A course that has been archived is left out.
export async function listMyCourses(userId: string): Promise<MyCourse[]> {
  const { student } = await ownRecord(userId);
  const enrollments = await EnrollmentModel.find(
    { studentId: student._id, isActive: true },
    { courseId: 1, monthlyFee: 1 },
  ).lean();
  const courseIds = enrollments.map((item) => item.courseId);

  const [courses, materials] = await Promise.all([
    CourseModel.find({ _id: { $in: courseIds }, status: 'active' })
      .collation({ locale: 'en', numericOrdering: true })
      .sort({ board: 1, classLevel: 1, subject: 1 })
      .lean(),
    MaterialModel.aggregate<{ _id: Types.ObjectId; count: number; latest: Date }>([
      { $match: { courseId: { $in: courseIds } } },
      { $group: { _id: '$courseId', count: { $sum: 1 }, latest: { $max: '$createdAt' } } },
    ]),
  ]);
  const feeByCourse = new Map(enrollments.map((item) => [String(item.courseId), item.monthlyFee]));
  const materialByCourse = new Map(materials.map((entry) => [String(entry._id), entry]));

  return courses.map((course) => {
    const id = String(course._id);
    const material = materialByCourse.get(id);
    return {
      id,
      name: course.name,
      board: course.board,
      classLevel: course.classLevel,
      subject: course.subject,
      monthlyFee: feeByCourse.get(id) ?? 0,
      materialCount: material?.count ?? 0,
      latestMaterialAt: material?.latest.toISOString() ?? null,
    };
  });
}

// The study material of one of the student's courses. A course the student is not in
// answers exactly like a course that does not exist.
export async function listMyMaterials(
  userId: string,
  courseId: string,
  query: MaterialListQuery,
): Promise<{ items: MaterialView[]; meta: PageMeta }> {
  if (!(await isEnrolledIn(userId, courseId))) throw courseNotFound();
  return listMaterials(courseId, query);
}

export async function getMyMaterial(userId: string, materialId: string): Promise<MaterialView> {
  const material = await MaterialModel.findById(materialId).lean();
  if (!material || !(await isEnrolledIn(userId, material.courseId))) {
    throw new AppError(404, 'MATERIAL_NOT_FOUND', 'This study material was not found.');
  }
  return toMaterialView(material);
}
