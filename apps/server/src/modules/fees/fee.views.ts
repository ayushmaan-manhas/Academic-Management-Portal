import type { ClientSession, Types } from 'mongoose';
import type {
  AdminFeeDue,
  AdminPayment,
  FeeDue as FeeDueView,
  Payment as PaymentView,
} from '@study-shack/shared';
import { AppError } from '../../lib/app-error.js';
import { istDateOf } from '../../lib/dates.js';
import { BranchModel } from '../branches/branch.model.js';
import { StudentModel } from '../students/student.model.js';
import { UserModel } from '../users/user.model.js';
import type { FeeDue } from './fee-due.model.js';
import { PaymentModel, type Payment } from './payment.model.js';

// How fee dues and payments are turned into what the API sends. The admin's side and
// the student's own side build the same shapes from here.

export type StoredDue = FeeDue & { _id: Types.ObjectId };
export type StoredPayment = Payment & { _id: Types.ObjectId };

export const dueNotFound = (): AppError =>
  new AppError(404, 'FEE_DUE_NOT_FOUND', 'This fee was not found.');
export const paymentNotFound = (): AppError =>
  new AppError(404, 'PAYMENT_NOT_FOUND', 'This payment was not found.');

// Runs a query inside the caller's transaction, when there is one.
export function inSession<Q extends { session(session: ClientSession | null): Q }>(
  query: Q,
  session: ClientSession | undefined,
): Q {
  return session ? query.session(session) : query;
}

// Today's calendar day in India.
export const todayInIndia = (): string => istDateOf(new Date());

// Still to pay, and the due date has passed. A due that is being checked is not
// overdue: the student has done their part.
export function isOverdue(due: Pick<FeeDue, 'status' | 'dueDate'>, today: string): boolean {
  return due.status === 'pending' && due.dueDate < today;
}

export function toPaymentView(payment: StoredPayment): PaymentView {
  const id = String(payment._id);
  return {
    id,
    feeDueId: String(payment.feeDueId),
    label: payment.label,
    amount: payment.amount,
    mode: payment.mode,
    transactionId: payment.transactionId ?? null,
    paidOn: payment.paidOn,
    screenshot: payment.screenshot
      ? {
          url: `/files/payments/${id}/screenshot`,
          width: payment.screenshot.width,
          height: payment.screenshot.height,
        }
      : null,
    note: payment.note,
    status: payment.status,
    rejectReason: payment.rejectReason ?? null,
    submittedAt: payment.createdAt.toISOString(),
    verifiedAt: payment.verifiedAt ? payment.verifiedAt.toISOString() : null,
    receiptNo: payment.receiptNo ?? null,
    receiptUrl: payment.receiptNo ? `/files/payments/${id}/receipt.pdf` : null,
  };
}

export function toDueView(
  due: StoredDue,
  latestPayment: StoredPayment | null,
  today: string = todayInIndia(),
): FeeDueView {
  const id = String(due._id);
  return {
    id,
    feeType: due.feeType,
    period: due.period ?? null,
    label: due.label,
    amount: due.amount,
    dueDate: due.dueDate,
    message: due.message,
    status: due.status,
    overdue: isOverdue(due, today),
    upi: {
      id: due.upi.id ?? null,
      payeeName: due.upi.payeeName,
      qr: due.upi.qrImage
        ? {
            url: `/files/fee-dues/${id}/qr`,
            width: due.upi.qrImage.width,
            height: due.upi.qrImage.height,
          }
        : null,
    },
    createdAt: due.createdAt.toISOString(),
    paidAt: due.paidAt ? due.paidAt.toISOString() : null,
    payment: latestPayment ? toPaymentView(latestPayment) : null,
  };
}

// The newest payment of each due, whatever became of it.
export async function latestPaymentsFor(
  dueIds: ReadonlyArray<Types.ObjectId>,
  session?: ClientSession,
): Promise<Map<string, StoredPayment>> {
  if (dueIds.length === 0) return new Map();
  const payments: StoredPayment[] = await inSession(
    PaymentModel.find({ feeDueId: { $in: dueIds } })
      .sort({ createdAt: -1, _id: -1 })
      .lean(),
    session,
  );
  const latest = new Map<string, StoredPayment>();
  for (const payment of payments) {
    const key = String(payment.feeDueId);
    // The list is newest first, so the first one seen for a due is its newest.
    if (!latest.has(key)) latest.set(key, payment);
  }
  return latest;
}

export async function toDueViews(dues: StoredDue[]): Promise<FeeDueView[]> {
  const latest = await latestPaymentsFor(dues.map((due) => due._id));
  const today = todayInIndia();
  return dues.map((due) => toDueView(due, latest.get(String(due._id)) ?? null, today));
}

// ---------- The admin's side: with the student beside each row ----------

export interface StudentBrief {
  id: string;
  name: string;
  admissionNo: string | null;
  branchName: string;
}

const unknownStudent = (id: string): StudentBrief => ({
  id,
  name: 'A deleted student',
  admissionNo: null,
  branchName: '',
});

// The name, admission number and branch of some students, by student record id.
export async function studentBriefsFor(
  studentIds: ReadonlyArray<Types.ObjectId>,
  session?: ClientSession,
): Promise<Map<string, StudentBrief>> {
  const students = await inSession(
    StudentModel.find(
      { _id: { $in: studentIds } },
      { userId: 1, admissionNo: 1, branchId: 1 },
    ).lean(),
    session,
  );
  const [users, branches] = await Promise.all([
    inSession(
      UserModel.find(
        { _id: { $in: students.map((student) => student.userId) } },
        { name: 1 },
      ).lean(),
      session,
    ),
    inSession(
      BranchModel.find(
        { _id: { $in: students.map((student) => student.branchId) } },
        { name: 1 },
      ).lean(),
      session,
    ),
  ]);
  const nameByUser = new Map(users.map((user) => [String(user._id), user.name]));
  const nameByBranch = new Map(branches.map((branch) => [String(branch._id), branch.name]));
  return new Map(
    students.map((student) => [
      String(student._id),
      {
        id: String(student._id),
        name: nameByUser.get(String(student.userId)) ?? 'A deleted student',
        admissionNo: student.admissionNo ?? null,
        branchName: nameByBranch.get(String(student.branchId)) ?? 'A deleted branch',
      },
    ]),
  );
}

export async function toAdminDues(
  dues: StoredDue[],
  session?: ClientSession,
): Promise<AdminFeeDue[]> {
  const [latest, briefs] = await Promise.all([
    latestPaymentsFor(
      dues.map((due) => due._id),
      session,
    ),
    studentBriefsFor(
      dues.map((due) => due.studentId),
      session,
    ),
  ]);
  const today = todayInIndia();
  return dues.map((due) => ({
    ...toDueView(due, latest.get(String(due._id)) ?? null, today),
    student: briefs.get(String(due.studentId)) ?? unknownStudent(String(due.studentId)),
    lastRemindedAt: due.lastRemindedAt ? due.lastRemindedAt.toISOString() : null,
    cancelReason: due.cancelReason ?? null,
  }));
}

export async function toAdminDue(due: StoredDue, session?: ClientSession): Promise<AdminFeeDue> {
  const [view] = await toAdminDues([due], session);
  if (!view) throw dueNotFound();
  return view;
}

export async function toAdminPayments(
  payments: StoredPayment[],
  dues: ReadonlyArray<StoredDue>,
  session?: ClientSession,
): Promise<AdminPayment[]> {
  const verifierIds = payments.flatMap((payment) =>
    payment.verifiedBy ? [payment.verifiedBy] : [],
  );
  const [briefs, verifiers] = await Promise.all([
    studentBriefsFor(
      payments.map((payment) => payment.studentId),
      session,
    ),
    inSession(UserModel.find({ _id: { $in: verifierIds } }, { name: 1 }).lean(), session),
  ]);
  const dueById = new Map(dues.map((due) => [String(due._id), due]));
  const nameByVerifier = new Map(verifiers.map((user) => [String(user._id), user.name]));
  return payments.map((payment) => {
    const due = dueById.get(String(payment.feeDueId));
    return {
      ...toPaymentView(payment),
      student: briefs.get(String(payment.studentId)) ?? unknownStudent(String(payment.studentId)),
      due: {
        amount: due?.amount ?? payment.amount,
        dueDate: due?.dueDate ?? payment.paidOn,
        status: due?.status ?? 'cancelled',
      },
      verifiedByName: payment.verifiedBy
        ? (nameByVerifier.get(String(payment.verifiedBy)) ?? null)
        : null,
    };
  });
}
