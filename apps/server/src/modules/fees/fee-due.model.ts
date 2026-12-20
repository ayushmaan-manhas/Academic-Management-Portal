import { model, Schema, type HydratedDocument, type Types } from 'mongoose';
import { FEE_DUE_STATUSES, FEE_TYPES, type FeeDueStatus, type FeeType } from '@study-shack/shared';

// One amount that one student owes: the fee for a month, or another fee.
export interface FeeDue {
  // The student's record (`students`), and their login (`users`). The login is kept
  // here too, so "is this due mine?" is one lookup on the due itself.
  studentId: Types.ObjectId;
  userId: Types.ObjectId;
  // The student's branch when the due was created.
  branchId: Types.ObjectId;
  feeType: FeeType;
  // For a monthly fee, the month it is for: "2026-12".
  period?: string | null;
  // The month the due is counted under in lists and totals: the period of a monthly
  // fee, or the month of the due date of another fee.
  month: string;
  // "Monthly fee for December 2026", or what the teacher typed: "Exam fee".
  label: string;
  // In paise.
  amount: number;
  // A calendar day in India: "2026-12-10".
  dueDate: string;
  message: string;
  // What to pay with, copied when the due was made. A later change in Settings does
  // not change a due that was already sent.
  upi: {
    id?: string | null;
    payeeName: string;
    qrImage?: { key: string; width: number; height: number } | null;
  };
  // The notification that announced it, if one did (a cash payment creates none).
  reminderId?: Types.ObjectId | null;
  status: FeeDueStatus;
  // True for a monthly fee that has not been cancelled. The unique index below covers
  // only these, so a student can never have two fees for one month, yet a cancelled
  // one does not stand in the way of a new one.
  countsForMonth: boolean;
  paidAt?: Date | null;
  // The payment being checked, or the one that paid it. Cleared when a payment is rejected.
  paymentId?: Types.ObjectId | null;
  lastRemindedAt?: Date | null;
  cancelledAt?: Date | null;
  cancelReason?: string | null;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const pictureSchema = new Schema(
  {
    key: { type: String, required: true },
    width: { type: Number, required: true },
    height: { type: Number, required: true },
  },
  { _id: false },
);

const feeDueSchema = new Schema<FeeDue>(
  {
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    feeType: { type: String, enum: FEE_TYPES, required: true },
    period: { type: String, default: null },
    month: { type: String, required: true },
    label: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 1 },
    dueDate: { type: String, required: true },
    message: { type: String, default: '' },
    upi: {
      id: { type: String, default: null },
      payeeName: { type: String, default: 'The Study Shack' },
      qrImage: { type: pictureSchema, default: null },
    },
    reminderId: { type: Schema.Types.ObjectId, ref: 'Notification', default: null },
    status: { type: String, enum: FEE_DUE_STATUSES, required: true, default: 'pending' },
    countsForMonth: { type: Boolean, required: true, default: false },
    paidAt: { type: Date, default: null },
    paymentId: { type: Schema.Types.ObjectId, ref: 'Payment', default: null },
    lastRemindedAt: { type: Date, default: null },
    cancelledAt: { type: Date, default: null },
    cancelReason: { type: String, default: null },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true, collection: 'feedues' },
);

// One monthly fee per student per month. The index is "partial": it covers only the
// documents where countsForMonth is true, so other fees and cancelled ones are free.
feeDueSchema.index(
  { studentId: 1, period: 1 },
  { unique: true, partialFilterExpression: { countsForMonth: true } },
);
// A student's own dues, and the admin's list for one student.
feeDueSchema.index({ userId: 1, status: 1, dueDate: 1 });
feeDueSchema.index({ studentId: 1, dueDate: -1 });
// The admin's list and totals: by month, by status, by branch.
feeDueSchema.index({ month: 1, status: 1 });
feeDueSchema.index({ status: 1, dueDate: 1 });
feeDueSchema.index({ branchId: 1, month: 1 });

export type FeeDueDocument = HydratedDocument<FeeDue>;
export const FeeDueModel = model<FeeDue>('FeeDue', feeDueSchema);
