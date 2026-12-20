import { model, Schema, type HydratedDocument, type Types } from 'mongoose';
import {
  PAYMENT_MODES,
  PAYMENT_STATUSES,
  type PaymentMode,
  type PaymentStatus,
} from '@study-shack/shared';

// One attempt to pay a fee due: a UPI payment the student reported, or cash the teacher
// wrote down. A due can have several over time (a rejected one, then a good one), but
// only one that is being checked or verified.
export interface Payment {
  feeDueId: Types.ObjectId;
  studentId: Types.ObjectId;
  userId: Types.ObjectId;
  branchId: Types.ObjectId;
  // What was paid for, copied from the due: "Monthly fee for December 2026".
  label: string;
  // In paise. Always the due's amount: there are no part payments.
  amount: number;
  mode: PaymentMode;
  // The UPI transaction ID (UTR), in capitals without spaces. Null for cash.
  transactionId?: string | null;
  // True while this payment "holds" its transaction ID: while it is being checked or
  // is verified. Rejecting it lets go, so the ID can be used again. The unique index
  // below covers only the payments that hold theirs.
  holdsTxnId: boolean;
  // The day the money was paid, in India: "2026-12-08".
  paidOn: string;
  // A file in private storage, served only through /files/payments/:id/screenshot.
  screenshot?: { key: string; width: number; height: number } | null;
  // The teacher's note on a cash payment.
  note: string;
  status: PaymentStatus;
  rejectReason?: string | null;
  verifiedBy?: Types.ObjectId | null;
  verifiedAt?: Date | null;
  // "SSR-2026-0001". Given when the payment is verified, and never changed.
  receiptNo?: string;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<Payment>(
  {
    feeDueId: { type: Schema.Types.ObjectId, ref: 'FeeDue', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    label: { type: String, required: true },
    amount: { type: Number, required: true, min: 1 },
    mode: { type: String, enum: PAYMENT_MODES, required: true },
    transactionId: { type: String, default: null },
    holdsTxnId: { type: Boolean, required: true, default: false },
    paidOn: { type: String, required: true },
    screenshot: {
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
    note: { type: String, default: '' },
    status: { type: String, enum: PAYMENT_STATUSES, required: true },
    rejectReason: { type: String, default: null },
    verifiedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    verifiedAt: { type: Date, default: null },
    receiptNo: { type: String },
  },
  { timestamps: true },
);

// A transaction ID pays for one thing only. Two students reporting the same ID, or one
// student reporting it for two fees, is refused by the database itself, even when both
// requests arrive at the same moment.
paymentSchema.index(
  { transactionId: 1 },
  { unique: true, partialFilterExpression: { holdsTxnId: true } },
);
// No two payments share a receipt number. Only payments that have one are in the index.
paymentSchema.index(
  { receiptNo: 1 },
  { unique: true, partialFilterExpression: { receiptNo: { $type: 'string' } } },
);
// The verification queue, oldest first, and a student's history, newest first.
paymentSchema.index({ status: 1, createdAt: 1 });
paymentSchema.index({ userId: 1, createdAt: -1 });
paymentSchema.index({ studentId: 1, createdAt: -1 });

export type PaymentDocument = HydratedDocument<Payment>;
export const PaymentModel = model<Payment>('Payment', paymentSchema);
