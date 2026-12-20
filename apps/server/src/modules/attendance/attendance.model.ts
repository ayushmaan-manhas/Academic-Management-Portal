import { model, Schema, type HydratedDocument, type Types } from 'mongoose';
import { ATTENDANCE_STATUSES, type AttendanceStatus } from '@study-shack/shared';

// How one student did in one course on one day.
export interface Attendance {
  // The student's branch when the day was marked. Rosters and reports filter on it.
  branchId: Types.ObjectId;
  courseId: Types.ObjectId;
  // The student's record (`students`), not their login.
  studentId: Types.ObjectId;
  // A calendar day in India: "2026-12-08".
  date: string;
  status: AttendanceStatus;
  // The admin who saved it last.
  markedBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const attendanceSchema = new Schema<Attendance>(
  {
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    courseId: { type: Schema.Types.ObjectId, ref: 'Course', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    date: { type: String, required: true },
    status: { type: String, enum: ATTENDANCE_STATUSES, required: true },
    markedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'attendance' },
);

// One record per student, course and day. Saving a day again changes the record that
// is there; the database refuses a second one, even from two requests at one moment.
attendanceSchema.index({ courseId: 1, studentId: 1, date: 1 }, { unique: true });
// A student's own attendance over a range of days.
attendanceSchema.index({ studentId: 1, date: 1 });
// One day's roster, and the reports for a course or a branch over a range of days.
attendanceSchema.index({ courseId: 1, date: 1 });
attendanceSchema.index({ branchId: 1, date: 1 });

export type AttendanceDocument = HydratedDocument<Attendance>;
export const AttendanceModel = model<Attendance>('Attendance', attendanceSchema);
