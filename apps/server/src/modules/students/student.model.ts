import { model, Schema, type HydratedDocument, type Types } from 'mongoose';
import { PARENT_RELATIONS, type ParentRelation } from '@study-shack/shared';

// A student's record at the academy. The login itself (username, password, name, the
// student's own phone and email, and the status) is the `users` document it points to.
export interface Student {
  userId: Types.ObjectId;
  // The home branch.
  branchId: Types.ObjectId;
  // "SS-2026-0001". Not set until the student is approved or added by the admin.
  admissionNo?: string;
  board: string;
  classLevel: string;
  school: string;
  // A calendar day: "2012-08-21".
  dateOfBirth: string;
  // Subjects the family said they were interested in when registering.
  subjects: string;
  // A file in private storage, served only through /files/students/:id/photo.
  photo?: { key: string; width: number; height: number } | null;
  address: { line1: string; area: string; city: string; state: string; pincode: string };
  parent: { name: string; relation: ParentRelation; phone: string; email?: string | null };
  rejectReason?: string | null;
  approvedAt?: Date | null;
  approvedBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const studentSchema = new Schema<Student>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    admissionNo: { type: String },
    board: { type: String, required: true, trim: true },
    classLevel: { type: String, required: true },
    school: { type: String, required: true, trim: true },
    dateOfBirth: { type: String, required: true },
    subjects: { type: String, default: '' },
    photo: {
      type: new Schema(
        {
          key: { type: String, required: true },
          width: { type: Number, required: true },
          height: { type: Number, required: true },
        },
        { _id: false },
      ),
      default: null,
    },
    address: {
      line1: { type: String, required: true, trim: true },
      area: { type: String, required: true, trim: true },
      city: { type: String, required: true, trim: true },
      state: { type: String, required: true, trim: true },
      pincode: { type: String, required: true },
    },
    parent: {
      name: { type: String, required: true, trim: true },
      relation: { type: String, enum: PARENT_RELATIONS, required: true },
      phone: { type: String, required: true },
      email: { type: String, lowercase: true, trim: true, default: null },
    },
    rejectReason: { type: String, default: null },
    approvedAt: { type: Date, default: null },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

// No two students share an admission number. The index covers only the documents
// that have one ("partial"), so any number of waiting registrations can have none.
studentSchema.index(
  { admissionNo: 1 },
  { unique: true, partialFilterExpression: { admissionNo: { $type: 'string' } } },
);
studentSchema.index({ board: 1, classLevel: 1 });

export type StudentDocument = HydratedDocument<Student>;
export const StudentModel = model<Student>('Student', studentSchema);
