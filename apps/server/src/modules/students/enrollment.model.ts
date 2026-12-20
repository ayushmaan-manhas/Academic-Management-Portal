import { model, Schema, type HydratedDocument, type Types } from 'mongoose';

// One student in one course, with the monthly fee agreed for it.
//
// Ending an enrollment does not delete it: `isActive` turns false and `endDate` is set,
// so the attendance and payments that belong to it keep their meaning.
export interface Enrollment {
  // The student's record (`students`), not their login.
  studentId: Types.ObjectId;
  courseId: Types.ObjectId;
  // The student's branch, kept here so lists by branch need no second lookup.
  branchId: Types.ObjectId;
  // In paise: 150000 is ₹1,500.00.
  monthlyFee: number;
  // Calendar days in India: "2026-12-07".
  startDate: string;
  endDate?: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const enrollmentSchema = new Schema<Enrollment>(
  {
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    courseId: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    monthlyFee: { type: Number, required: true, min: 0 },
    startDate: { type: String, required: true },
    endDate: { type: String, default: null },
    isActive: { type: Boolean, required: true, default: true },
  },
  { timestamps: true },
);

// A student can be in a course only once at a time. Ended enrollments are left out
// of the index, so a student may leave a course and join it again later.
enrollmentSchema.index(
  { studentId: 1, courseId: 1 },
  { unique: true, partialFilterExpression: { isActive: true } },
);
// "Who is in this course?" for rosters and for the students list's course filter.
enrollmentSchema.index({ courseId: 1, isActive: 1 });
enrollmentSchema.index({ studentId: 1, isActive: 1 });

export type EnrollmentDocument = HydratedDocument<Enrollment>;
export const EnrollmentModel = model<Enrollment>('Enrollment', enrollmentSchema);
