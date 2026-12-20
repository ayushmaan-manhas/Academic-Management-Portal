import { model, Schema, type HydratedDocument, type Types } from 'mongoose';
import { COURSE_STATUSES, type CourseStatus } from '@study-shack/shared';

// Something the academy teaches: one subject, for one class, of one board.
export interface Course {
  board: string;
  // "class" is a reserved word in JavaScript, so the field is classLevel.
  classLevel: string;
  subject: string;
  // Built from the three parts: "CBSE-10-Mathematics".
  name: string;
  // The name in lowercase. The unique index is on this, so two courses cannot differ
  // only in capital letters.
  nameKey: string;
  description: string;
  // The branches where the course is taught.
  branchIds: Types.ObjectId[];
  // An archived course is hidden from the website and from students, but its
  // material and history are kept.
  status: CourseStatus;
  createdAt: Date;
  updatedAt: Date;
}

const courseSchema = new Schema<Course>(
  {
    board: { type: String, required: true, trim: true },
    classLevel: { type: String, required: true },
    subject: { type: String, required: true, trim: true },
    name: { type: String, required: true },
    nameKey: { type: String, required: true, unique: true },
    description: { type: String, default: '' },
    branchIds: { type: [Schema.Types.ObjectId], ref: 'Branch', default: [] },
    status: { type: String, enum: COURSE_STATUSES, default: 'active' },
  },
  { timestamps: true },
);

// "Which courses does this branch teach?" for the branch page.
courseSchema.index({ branchIds: 1, status: 1 });
courseSchema.index({ status: 1, board: 1, classLevel: 1 });

export type CourseDocument = HydratedDocument<Course>;
export const CourseModel = model<Course>('Course', courseSchema);
