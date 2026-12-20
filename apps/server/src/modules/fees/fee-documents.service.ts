import {
  financialYearOf,
  PAYMENT_MODE_LABELS,
  type StatementQuery,
  type UserRole,
} from '@study-shack/shared';
import { AppError } from '../../lib/app-error.js';
import {
  formatIstDate,
  formatIstDateShort,
  formatIstDateTime,
  istDateOf,
} from '../../lib/dates.js';
import { receiptPdf } from '../../lib/pdf/receipt.js';
import { statementPdf, type StatementRow } from '../../lib/pdf/statement.js';
import { BranchModel } from '../branches/branch.model.js';
import { getAcademySettings } from '../settings/settings.service.js';
import { StudentModel } from '../students/student.model.js';
import { studentNotFound, type StoredStudent } from '../students/student.views.js';
import { UserModel } from '../users/user.model.js';
import { FeeDueModel } from './fee-due.model.js';
import { isOverdue, todayInIndia } from './fee.views.js';
import { PaymentModel } from './payment.model.js';
import { loadPaymentFor } from './payment.service.js';

// The two documents a family can download: a receipt for one payment, and a statement
// of a student's fees over a range of dates. Both are PDFs drawn in lib/pdf.

export interface PdfFile {
  // The name the browser saves it under.
  fileName: string;
  data: Buffer;
}

async function academyDetails() {
  const settings = await getAcademySettings();
  return {
    name: settings.academyName,
    phone: settings.contact.phone,
    email: settings.contact.email,
    address: settings.contact.address,
  };
}

// The lines that say who a document is about.
async function studentDetails(student: StoredStudent) {
  const [user, branch] = await Promise.all([
    UserModel.findById(student.userId, { name: 1 }).lean(),
    BranchModel.findById(student.branchId, { name: 1 }).lean(),
  ]);
  return {
    name: user?.name ?? 'A student',
    admissionNo: student.admissionNo ?? null,
    classLine: `${student.board}, class ${student.classLevel}`,
    branchName: branch?.name ?? '',
  };
}

// ---------- Receipts ----------

// The receipt of a payment, for an admin or the student who paid. Only a verified
// payment has one. Every refusal is the same "not found".
export async function receiptFor(
  paymentId: string,
  viewer: { id: string; role: UserRole },
): Promise<PdfFile> {
  const payment = await loadPaymentFor(paymentId, viewer);
  const student = await StudentModel.findById(payment.studentId).lean();
  if (payment.status !== 'verified' || !payment.receiptNo || !payment.verifiedAt || !student) {
    throw new AppError(404, 'FILE_NOT_FOUND', 'This file was not found.');
  }
  const [academy, about, verifier] = await Promise.all([
    academyDetails(),
    studentDetails(student),
    payment.verifiedBy ? UserModel.findById(payment.verifiedBy, { name: 1 }).lean() : null,
  ]);
  const data = await receiptPdf({
    receiptNo: payment.receiptNo,
    issuedOn: formatIstDate(istDateOf(payment.verifiedAt)),
    academy,
    student: about,
    feeLabel: payment.label,
    amount: payment.amount,
    mode: payment.mode,
    transactionId: payment.transactionId ?? null,
    paidOn: formatIstDate(payment.paidOn),
    note: payment.note,
    verifiedBy: verifier?.name ?? null,
    verifiedAt: formatIstDateTime(payment.verifiedAt),
  });
  return { fileName: `receipt-${payment.receiptNo}.pdf`, data };
}

// ---------- Statements ----------

// A statement of one student's fees: every due whose due date falls in the range, how
// each was paid, and three sums. With no dates given it covers the financial year
// (1 April to 31 March) that today is in.
async function statementOf(student: StoredStudent, query: StatementQuery): Promise<PdfFile> {
  const today = todayInIndia();
  const year = financialYearOf(today);
  const from = query.from ?? year.from;
  const to = query.to ?? (query.from && query.from > year.to ? query.from : year.to);
  if (from > to) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', {
      to: ['The end date cannot be before the start date.'],
    });
  }

  const dues = await FeeDueModel.find({
    studentId: student._id,
    dueDate: { $gte: from, $lte: to },
  })
    .sort({ dueDate: 1, _id: 1 })
    .lean();
  const payments = await PaymentModel.find({
    _id: {
      $in: dues.flatMap((due) => (due.status === 'paid' && due.paymentId ? [due.paymentId] : [])),
    },
  }).lean();
  const paymentById = new Map(payments.map((payment) => [String(payment._id), payment]));

  const totals = { billed: 0, paid: 0, outstanding: 0 };
  const rows: StatementRow[] = dues.map((due) => {
    const payment = due.paymentId ? paymentById.get(String(due.paymentId)) : undefined;
    if (due.status !== 'cancelled') {
      totals.billed += due.amount;
      if (due.status === 'paid') totals.paid += due.amount;
      else totals.outstanding += due.amount;
    }
    const overdue = isOverdue(due, today);
    return {
      dueDate: formatIstDateShort(due.dueDate),
      feeLabel: due.label,
      status:
        due.status === 'paid'
          ? 'Paid'
          : due.status === 'cancelled'
            ? 'Cancelled'
            : due.status === 'submitted'
              ? 'Being checked'
              : overdue
                ? 'Overdue'
                : 'To pay',
      tone:
        due.status === 'paid'
          ? 'paid'
          : due.status === 'cancelled'
            ? 'off'
            : overdue
              ? 'late'
              : 'open',
      paidLine: payment
        ? `${formatIstDateShort(payment.paidOn)}, ${PAYMENT_MODE_LABELS[payment.mode]}`
        : '',
      receiptNo: payment?.receiptNo ?? '',
      amount: due.amount,
    };
  });

  const [academy, about] = await Promise.all([academyDetails(), studentDetails(student)]);
  const data = await statementPdf({
    generatedOn: formatIstDate(today),
    from: formatIstDate(from),
    to: formatIstDate(to),
    academy,
    student: about,
    rows,
    totals,
  });
  const who = student.admissionNo ?? 'student';
  return { fileName: `fee-statement-${who}-${from}-to-${to}.pdf`, data };
}

// The admin asks by the student record's id.
export async function statementForStudent(
  studentId: string,
  query: StatementQuery,
): Promise<PdfFile> {
  const student = await StudentModel.findById(studentId).lean();
  if (!student) throw studentNotFound();
  return statementOf(student, query);
}

// A student gets their own, found through the login.
export async function statementForUser(userId: string, query: StatementQuery): Promise<PdfFile> {
  const student = await StudentModel.findOne({ userId }).lean();
  if (!student) throw studentNotFound();
  return statementOf(student, query);
}
