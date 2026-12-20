import { access } from 'node:fs/promises';
import { Types, type ClientSession, type QueryFilter } from 'mongoose';
import {
  monthlyFeeLabel,
  type AdminFeeDue,
  type AdminPayment,
  type AdminPaymentListQuery,
  type CashPaymentInput,
  type CashWithDueInput,
  type FeeDue as FeeDueView,
  type MyPaymentListQuery,
  type Payment as PaymentView,
  type PaymentRejectInput,
  type PaymentSubmitInput,
  type UserRole,
} from '@study-shack/shared';
import { getEnv } from '../../config/env.js';
import { enqueueEmail } from '../../jobs/queue.js';
import type { PageMeta } from '../../lib/api-response.js';
import { AppError } from '../../lib/app-error.js';
import { addDays, formatIstDate } from '../../lib/dates.js';
import { deletePrivateFile, privateFilePath, savePrivateFile } from '../../lib/files.js';
import { processImage } from '../../lib/images.js';
import {
  paymentRejectedEmail,
  paymentSubmittedAdminEmail,
  paymentVerifiedEmail,
} from '../../lib/mail/templates.js';
import { formatInr } from '../../lib/money.js';
import { afterCommit, withTransaction } from '../../lib/with-transaction.js';
import { recordAudit } from '../audit/audit.service.js';
import type { Actor } from '../branches/branch.service.js';
import {
  notifyAdmins,
  notifyUser,
  pushAdminCounts,
} from '../notifications/notification.service.js';
import { getStoredUpi } from '../settings/upi.service.js';
import { ensureReceiptCounter, nextReceiptNo } from '../students/counter.model.js';
import { isDuplicateKeyError } from '../students/registration.service.js';
import { StudentModel } from '../students/student.model.js';
import { familyEmails, loadStudent } from '../students/student.views.js';
import { adminEmailAddresses } from '../users/user.service.js';
import { UserModel } from '../users/user.model.js';
import { FeeDueModel } from './fee-due.model.js';
import { announceDue } from './fee-due.service.js';
import {
  dueNotFound,
  paymentNotFound,
  studentBriefsFor,
  toAdminDue,
  toAdminPayments,
  toDueView,
  toPaymentView,
  todayInIndia,
  type StoredDue,
  type StoredPayment,
} from './fee.views.js';
import { PaymentModel, type Payment } from './payment.model.js';

// Payments: a student reports a UPI payment, and the teacher verifies or rejects it;
// or the teacher records cash. Every step that changes both the payment and its due
// runs in a transaction, so the two can never disagree.

// Payment screenshots sit in storage/private/payments/.
const FOLDER = 'payments';

const fieldError = (field: string, message: string): AppError =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', { [field]: [message] });

const notPayable = (status: StoredDue['status']): AppError =>
  new AppError(
    409,
    'DUE_NOT_PAYABLE',
    status === 'submitted'
      ? 'A payment for this fee is already being checked.'
      : status === 'paid'
        ? 'This fee is already paid.'
        : 'This fee was cancelled, so there is nothing to pay.',
  );

const notWaiting = (): AppError =>
  new AppError(409, 'PAYMENT_NOT_WAITING', 'This payment has already been verified or rejected.');

const transactionIdUsed = (): AppError =>
  new AppError(409, 'TRANSACTION_ID_USED', 'Some fields are invalid.', {
    transactionId: [
      'This transaction ID has already been used for a payment. Check it in your UPI app.',
    ],
  });

// The day the money was paid cannot be in the future, or more than a year ago.
function checkPaidOn(paidOn: string): void {
  const today = todayInIndia();
  if (paidOn > today) throw fieldError('paidOn', 'This date is in the future.');
  if (paidOn < addDays(today, -366)) {
    throw fieldError('paidOn', 'This date is more than a year ago. Check the year.');
  }
}

// Who to write to about a due: the student's own address and the parent's.
async function familyOf(
  due: Pick<StoredDue, 'userId' | 'studentId'>,
  session: ClientSession,
): Promise<{ user: { _id: Types.ObjectId; name: string }; emails: string[] }> {
  const [user, student] = await Promise.all([
    UserModel.findById(due.userId, { name: 1, email: 1 }).session(session).lean(),
    StudentModel.findById(due.studentId, { parent: 1 }).session(session).lean(),
  ]);
  if (!user || !student) throw dueNotFound();
  return { user, emails: familyEmails(user, student) };
}

const studentFeeLink = (dueId: Types.ObjectId | string): string => `/student/fees/${String(dueId)}`;

// ---------- The student reports a UPI payment ----------

export async function submitPayment(
  userId: string,
  dueId: string,
  input: PaymentSubmitInput,
  screenshotFile: Buffer | undefined,
): Promise<FeeDueView> {
  const due = await FeeDueModel.findOne({ _id: dueId, userId }).lean();
  if (!due) throw dueNotFound();
  if (due.status !== 'pending') throw notPayable(due.status);
  checkPaidOn(input.paidOn);

  // The picture is checked and saved first; it is deleted again if the payment is not.
  let screenshot: Payment['screenshot'] = null;
  if (screenshotFile) {
    const image = await processImage(screenshotFile);
    screenshot = {
      key: await savePrivateFile(FOLDER, 'webp', image.data),
      width: image.width,
      height: image.height,
    };
  }
  const adminEmails = await adminEmailAddresses();

  try {
    return await withTransaction(async (session) => {
      const paymentId = new Types.ObjectId();
      // The filter repeats the status check. If two tabs submit at the same moment,
      // only one of them finds the due still "pending".
      const updated = await FeeDueModel.findOneAndUpdate(
        { _id: due._id, userId, status: 'pending' },
        { $set: { status: 'submitted', paymentId } },
        { returnDocument: 'after', session },
      ).lean();
      if (!updated) throw notPayable('submitted');

      const [created] = await PaymentModel.create(
        [
          {
            _id: paymentId,
            feeDueId: due._id,
            studentId: due.studentId,
            userId: due.userId,
            branchId: due.branchId,
            label: due.label,
            amount: updated.amount,
            mode: 'upi',
            transactionId: input.transactionId,
            holdsTxnId: true,
            paidOn: input.paidOn,
            screenshot,
            status: 'submitted',
          },
        ],
        { session },
      );
      if (!created) throw new Error('The payment was not created.');

      const brief = (await studentBriefsFor([due.studentId], session)).get(String(due.studentId));
      const name = brief?.name ?? 'A student';
      const amount = formatInr(updated.amount);
      await notifyAdmins(
        {
          event: 'payment.submitted',
          title: 'Payment to check',
          body: `${name} reports paying ${amount} for "${due.label}". Transaction ID: ${input.transactionId}.`,
          link: '/admin/fees?tab=verify',
        },
        session,
      );
      if (adminEmails.length > 0) {
        await enqueueEmail(
          paymentSubmittedAdminEmail({
            to: adminEmails,
            studentName: name,
            admissionNo: brief?.admissionNo ?? null,
            label: due.label,
            amount,
            transactionId: input.transactionId,
            paidOn: formatIstDate(input.paidOn),
            link: `${getEnv().WEB_ORIGIN}/admin/fees?tab=verify`,
          }),
          session,
        );
      }
      afterCommit(session, () => announceDue(updated));
      return toDueView(updated, created.toObject());
    });
  } catch (error) {
    if (screenshot) await deletePrivateFile(screenshot.key);
    // The unique index on transaction IDs refused it.
    if (isDuplicateKeyError(error)) throw transactionIdUsed();
    throw error;
  }
}

// ---------- The teacher checks it ----------

async function adminViewOf(payment: StoredPayment, due: StoredDue, session: ClientSession) {
  const [view] = await toAdminPayments([payment], [due], session);
  if (!view) throw paymentNotFound();
  return view;
}

// Marks a payment as verified, its due as paid, and gives the payment its receipt
// number: three writes that must all happen or none. In a transaction they do, and if
// two verify requests race, the second one finds the payment no longer "submitted".
export async function verifyPayment(id: string, actor: Actor): Promise<AdminPayment> {
  await ensureReceiptCounter();
  return withTransaction(async (session) => {
    const now = new Date();
    const waiting = await PaymentModel.findById(id).session(session).lean();
    if (!waiting) throw paymentNotFound();
    if (waiting.status !== 'submitted') throw notWaiting();

    const receiptNo = await nextReceiptNo(session, now);
    const payment = await PaymentModel.findOneAndUpdate(
      { _id: id, status: 'submitted' },
      {
        $set: {
          status: 'verified',
          verifiedBy: new Types.ObjectId(actor.id),
          verifiedAt: now,
          receiptNo,
        },
      },
      { returnDocument: 'after', session },
    ).lean();
    if (!payment) throw notWaiting();

    const due = await FeeDueModel.findOneAndUpdate(
      { _id: payment.feeDueId, status: 'submitted', paymentId: payment._id },
      { $set: { status: 'paid', paidAt: now } },
      { returnDocument: 'after', session },
    ).lean();
    if (!due) throw notWaiting();

    await tellPaid({ due, payment, receiptNo }, session);
    await recordAudit(
      {
        actorId: actor.id,
        action: 'payment.verified',
        entity: 'payment',
        entityId: id,
        summary: `Verified ${formatInr(payment.amount)} for "${payment.label}" (transaction ${payment.transactionId ?? ''}). Receipt ${receiptNo}.`,
        ip: actor.ip,
      },
      session,
    );
    afterCommit(session, () => {
      announceDue(due);
      pushAdminCounts();
    });
    return adminViewOf(payment, due, session);
  });
}

// The notification and email a family gets once a payment counts: verified UPI, or cash.
async function tellPaid(
  input: { due: StoredDue; payment: StoredPayment; receiptNo: string },
  session: ClientSession,
): Promise<void> {
  const { due, payment, receiptNo } = input;
  const { user, emails } = await familyOf(due, session);
  const amount = formatInr(payment.amount);
  const cash = payment.mode === 'cash';
  await notifyUser(
    user,
    {
      event: cash ? 'payment.cash' : 'payment.verified',
      title: cash ? 'Cash payment received' : 'Payment verified',
      body: cash
        ? `We received ${amount} in cash for "${due.label}". Receipt ${receiptNo}.`
        : `Your payment of ${amount} for "${due.label}" is confirmed. Receipt ${receiptNo}.`,
      link: studentFeeLink(due._id),
    },
    session,
  );
  if (emails.length > 0) {
    await enqueueEmail(
      paymentVerifiedEmail({
        to: emails,
        studentName: user.name,
        label: due.label,
        amount,
        receiptNo,
        mode: payment.mode,
        link: `${getEnv().WEB_ORIGIN}${studentFeeLink(due._id)}`,
      }),
      session,
    );
  }
}

// Rejects a payment with a reason. The due goes back to "to pay", and the transaction
// ID is let go, so it can be entered again (for this fee, or the one it really paid).
export async function rejectPayment(
  id: string,
  input: PaymentRejectInput,
  actor: Actor,
): Promise<AdminPayment> {
  return withTransaction(async (session) => {
    const payment = await PaymentModel.findOneAndUpdate(
      { _id: id, status: 'submitted' },
      { $set: { status: 'rejected', holdsTxnId: false, rejectReason: input.reason } },
      { returnDocument: 'after', session },
    ).lean();
    if (!payment) {
      if (!(await PaymentModel.exists({ _id: id }).session(session))) throw paymentNotFound();
      throw notWaiting();
    }
    const due = await FeeDueModel.findOneAndUpdate(
      { _id: payment.feeDueId, status: 'submitted', paymentId: payment._id },
      { $set: { status: 'pending', paymentId: null } },
      { returnDocument: 'after', session },
    ).lean();
    if (!due) throw notWaiting();

    const { user, emails } = await familyOf(due, session);
    const amount = formatInr(payment.amount);
    await notifyUser(
      user,
      {
        event: 'payment.rejected',
        title: 'Payment not confirmed',
        body: `We could not confirm your payment for "${due.label}". Reason: ${input.reason} Please check the transaction ID and send it again.`,
        link: studentFeeLink(due._id),
      },
      session,
    );
    if (emails.length > 0) {
      await enqueueEmail(
        paymentRejectedEmail({
          to: emails,
          studentName: user.name,
          label: due.label,
          amount,
          reason: input.reason,
          link: `${getEnv().WEB_ORIGIN}${studentFeeLink(due._id)}`,
        }),
        session,
      );
    }
    await recordAudit(
      {
        actorId: actor.id,
        action: 'payment.rejected',
        entity: 'payment',
        entityId: id,
        summary: `Rejected ${amount} for "${payment.label}" (transaction ${payment.transactionId ?? ''}): ${input.reason}`,
        ip: actor.ip,
      },
      session,
    );
    afterCommit(session, () => {
      announceDue(due);
      pushAdminCounts();
    });
    return adminViewOf(payment, due, session);
  });
}

// ---------- Cash ----------

function cashPaymentOf(
  due: StoredDue,
  input: { paidOn: string; note: string },
  receiptNo: string,
  actor: Actor,
  now: Date,
) {
  return {
    _id: new Types.ObjectId(),
    feeDueId: due._id,
    studentId: due.studentId,
    userId: due.userId,
    branchId: due.branchId,
    label: due.label,
    amount: due.amount,
    mode: 'cash' as const,
    transactionId: null,
    holdsTxnId: false,
    paidOn: input.paidOn,
    note: input.note,
    status: 'verified' as const,
    verifiedBy: new Types.ObjectId(actor.id),
    verifiedAt: now,
    receiptNo,
  };
}

async function finishCash(
  due: StoredDue,
  payment: StoredPayment,
  actor: Actor,
  session: ClientSession,
): Promise<AdminFeeDue> {
  const receiptNo = payment.receiptNo ?? '';
  await tellPaid({ due, payment, receiptNo }, session);
  await recordAudit(
    {
      actorId: actor.id,
      action: 'payment.cash_recorded',
      entity: 'payment',
      entityId: String(payment._id),
      summary: `Recorded ${formatInr(payment.amount)} in cash for "${payment.label}". Receipt ${receiptNo}.`,
      ip: actor.ip,
    },
    session,
  );
  afterCommit(session, () => announceDue(due));
  return toAdminDue(due, session);
}

// Cash received for a due that is waiting to be paid. The payment is the teacher's own
// word, so it is created as verified and gets its receipt number at once.
export async function recordCash(
  dueId: string,
  input: CashPaymentInput,
  actor: Actor,
): Promise<AdminFeeDue> {
  checkPaidOn(input.paidOn);
  await ensureReceiptCounter();
  return withTransaction(async (session) => {
    const now = new Date();
    const before = await FeeDueModel.findById(dueId).session(session).lean();
    if (!before) throw dueNotFound();
    if (before.status !== 'pending') throw notPayable(before.status);

    const receiptNo = await nextReceiptNo(session, now);
    const fields = cashPaymentOf(before, input, receiptNo, actor, now);
    const due = await FeeDueModel.findOneAndUpdate(
      { _id: before._id, status: 'pending' },
      { $set: { status: 'paid', paidAt: now, paymentId: fields._id } },
      { returnDocument: 'after', session },
    ).lean();
    if (!due) throw notPayable('submitted');
    const [created] = await PaymentModel.create([fields], { session });
    if (!created) throw new Error('The payment was not created.');
    return finishCash(due, created.toObject(), actor, session);
  });
}

// Cash received for a fee nobody had asked for yet: the due and its payment are
// created together, already paid.
export async function recordCashWithDue(
  studentId: string,
  input: CashWithDueInput,
  actor: Actor,
): Promise<AdminFeeDue> {
  checkPaidOn(input.paidOn);
  const { student, user } = await loadStudent(studentId);
  if (user.status !== 'active' && user.status !== 'disabled') {
    throw new AppError(
      409,
      'STUDENT_NOT_APPROVED',
      'Approve this registration first. Fees are kept for approved students.',
    );
  }
  const [upi] = await Promise.all([getStoredUpi(), ensureReceiptCounter()]);
  const monthly = input.feeType === 'monthly' && Boolean(input.period);
  const label = monthly && input.period ? monthlyFeeLabel(input.period) : input.label;

  try {
    return await withTransaction(async (session) => {
      const now = new Date();
      const receiptNo = await nextReceiptNo(session, now);
      const dueId = new Types.ObjectId();
      const [createdDue] = await FeeDueModel.create(
        [
          {
            _id: dueId,
            studentId: student._id,
            userId: user._id,
            branchId: student.branchId,
            feeType: input.feeType,
            period: monthly ? input.period : null,
            month: monthly && input.period ? input.period : input.paidOn.slice(0, 7),
            label,
            amount: input.amount,
            // Paid on the spot, so the day it was paid is also the day it was due.
            dueDate: input.paidOn,
            upi: { id: upi.id, payeeName: upi.payeeName, qrImage: null },
            status: 'paid',
            countsForMonth: monthly,
            paidAt: now,
            createdBy: new Types.ObjectId(actor.id),
          },
        ],
        { session },
      );
      if (!createdDue) throw new Error('The fee was not created.');
      const fields = cashPaymentOf(createdDue.toObject(), input, receiptNo, actor, now);
      const due = await FeeDueModel.findOneAndUpdate(
        { _id: dueId },
        { $set: { paymentId: fields._id } },
        { returnDocument: 'after', session },
      ).lean();
      const [created] = await PaymentModel.create([fields], { session });
      if (!due || !created) throw new Error('The payment was not created.');
      return finishCash(due, created.toObject(), actor, session);
    });
  } catch (error) {
    // The student already has a fee for that month (the unique index refused it).
    if (isDuplicateKeyError(error)) {
      throw new AppError(409, 'DUE_EXISTS', 'Some fields are invalid.', {
        period: [
          'This student already has a fee for that month. Open it in the list and record the cash there.',
        ],
      });
    }
    throw error;
  }
}

// ---------- Lists ----------

export async function listPayments(
  query: AdminPaymentListQuery,
): Promise<{ items: AdminPayment[]; meta: PageMeta }> {
  const filter: QueryFilter<Payment> = {};
  if (query.status) filter.status = query.status;
  if (query.studentId) filter.studentId = new Types.ObjectId(query.studentId);
  const [payments, total] = await Promise.all([
    PaymentModel.find(filter)
      // The queue of payments to check is worked through oldest first, so nobody
      // waits longest. Everything else reads newest first.
      .sort(query.status === 'submitted' ? { createdAt: 1, _id: 1 } : { createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    PaymentModel.countDocuments(filter),
  ]);
  const dues = await FeeDueModel.find({
    _id: { $in: payments.map((payment) => payment.feeDueId) },
  }).lean();
  return {
    items: await toAdminPayments(payments, dues),
    meta: { page: query.page, limit: query.limit, total },
  };
}

export async function paymentCount(): Promise<{ submitted: number }> {
  return { submitted: await PaymentModel.countDocuments({ status: 'submitted' }) };
}

// A student's own payments, newest first: the history, with a receipt for each
// verified one.
export async function listMyPayments(
  userId: string,
  query: MyPaymentListQuery,
): Promise<{ items: PaymentView[]; meta: PageMeta }> {
  const filter: QueryFilter<Payment> = { userId };
  const [payments, total] = await Promise.all([
    PaymentModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    PaymentModel.countDocuments(filter),
  ]);
  return {
    items: payments.map((payment) => toPaymentView(payment)),
    meta: { page: query.page, limit: query.limit, total },
  };
}

// ---------- Private files ----------

const fileNotFound = (): AppError =>
  new AppError(404, 'FILE_NOT_FOUND', 'This file was not found.');

// A payment, for someone who may see it: an admin, or the student who made it.
// Anyone else gets the same "not found" as for a payment that does not exist.
export async function loadPaymentFor(
  id: string,
  viewer: { id: string; role: UserRole },
): Promise<StoredPayment> {
  const payment = await PaymentModel.findById(id).lean();
  if (!payment || (viewer.role !== 'admin' && String(payment.userId) !== viewer.id)) {
    throw fileNotFound();
  }
  return payment;
}

// Finds the file behind /files/payments/:id/screenshot.
export async function findScreenshot(
  id: string,
  viewer: { id: string; role: UserRole },
): Promise<string> {
  const payment = await loadPaymentFor(id, viewer);
  if (!payment.screenshot) throw fileNotFound();
  const filePath = privateFilePath(payment.screenshot.key);
  try {
    await access(filePath);
  } catch {
    throw fileNotFound();
  }
  return filePath;
}
