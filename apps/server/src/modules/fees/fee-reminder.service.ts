import { readFile } from 'node:fs/promises';
import { Types } from 'mongoose';
import {
  monthlyFeeLabel,
  type Audience,
  type FeeDueRemindInput,
  type FeeDueRemindResult,
  type FeeReminderInput,
  type FeeReminderPreview,
  type FeeReminderPreviewInput,
  type FeeReminderResult,
  type FeeSkipReason,
} from '@study-shack/shared';
import { getEnv } from '../../config/env.js';
import { AppError } from '../../lib/app-error.js';
import { formatIstDate } from '../../lib/dates.js';
import { deletePrivateFile, privateFilePath, savePrivateFile } from '../../lib/files.js';
import { feeReminderEmail } from '../../lib/mail/templates.js';
import { formatInr } from '../../lib/money.js';
import { afterCommit, withTransaction } from '../../lib/with-transaction.js';
import { realtime } from '../../realtime/hub.js';
import { recordAudit } from '../audit/audit.service.js';
import type { Actor } from '../branches/branch.service.js';
import { resolveAudience } from '../notifications/audience.js';
import type { StoredAudience } from '../notifications/notification.model.js';
import { deliver, type DeliveryRecipient } from '../notifications/notification.service.js';
import { getStoredUpi, saveQrPicture, type StoredPicture } from '../settings/upi.service.js';
import { EnrollmentModel } from '../students/enrollment.model.js';
import { isDuplicateKeyError } from '../students/registration.service.js';
import { StudentModel } from '../students/student.model.js';
import { familyEmails } from '../students/student.views.js';
import { UserModel } from '../users/user.model.js';
import { FeeDueModel, type FeeDue } from './fee-due.model.js';

// Fee reminders: the teacher asks a group of students for a fee. Each student gets a
// fee due of their own, a notification that opens it, and (if asked) an email.

// One student who would get a due.
interface Candidate {
  studentId: Types.ObjectId;
  userId: Types.ObjectId;
  branchId: Types.ObjectId;
  name: string;
  emails: string[];
  // In paise.
  amount: number;
}

interface Skipped {
  studentId: string;
  name: string;
  admissionNo: string | null;
  reason: FeeSkipReason;
}

interface Plan {
  audience: StoredAudience;
  // Active students the audience holds, before anyone is left out.
  students: number;
  toCreate: Candidate[];
  skipped: Skipped[];
}

interface PlanInput {
  audience: Audience;
  feeType: FeeReminderInput['feeType'];
  period?: string | undefined;
  amountMode: FeeReminderInput['amountMode'];
  amount?: number | null | undefined;
}

// Works out who would get a due and for how much, without saving anything. The preview
// and the real send both use it, so the numbers on the compose screen are the numbers
// that happen.
async function planReminder(input: PlanInput): Promise<Plan> {
  const { recipients, stored } = await resolveAudience(input.audience);
  const studentIds = recipients.map((recipient) => recipient.studentId);

  const [students, totals, existing] = await Promise.all([
    StudentModel.find({ _id: { $in: studentIds } }, { admissionNo: 1, branchId: 1 }).lean(),
    // Each student's monthly total: the fees of the courses they are in now, added up.
    input.amountMode === 'assigned'
      ? EnrollmentModel.aggregate<{ _id: Types.ObjectId; total: number }>([
          { $match: { studentId: { $in: studentIds }, isActive: true } },
          { $group: { _id: '$studentId', total: { $sum: '$monthlyFee' } } },
        ])
      : Promise.resolve([]),
    // Students who already have a fee for this month.
    input.feeType === 'monthly' && input.period
      ? FeeDueModel.distinct('studentId', {
          studentId: { $in: studentIds },
          period: input.period,
          countsForMonth: true,
        })
      : Promise.resolve([]),
  ]);
  const studentById = new Map(students.map((student) => [String(student._id), student]));
  const totalByStudent = new Map(totals.map((row) => [String(row._id), row.total]));
  const haveDue = new Set(existing.map((id) => String(id)));

  const toCreate: Candidate[] = [];
  const skipped: Skipped[] = [];
  for (const recipient of recipients) {
    const key = String(recipient.studentId);
    const student = studentById.get(key);
    if (!student) continue;
    const amount =
      input.amountMode === 'assigned' ? (totalByStudent.get(key) ?? 0) : (input.amount ?? 0);
    const reason: FeeSkipReason | null = haveDue.has(key)
      ? 'has_due'
      : amount <= 0
        ? 'zero_amount'
        : null;
    if (reason) {
      skipped.push({
        studentId: key,
        name: recipient.name,
        admissionNo: student.admissionNo ?? null,
        reason,
      });
      continue;
    }
    toCreate.push({
      studentId: recipient.studentId,
      userId: recipient.userId,
      branchId: student.branchId,
      name: recipient.name,
      emails: recipient.emails,
      amount,
    });
  }
  return { audience: stored, students: recipients.length, toCreate, skipped };
}

export async function previewReminder(input: FeeReminderPreviewInput): Promise<FeeReminderPreview> {
  const plan = await planReminder(input);
  return {
    label: plan.audience.label,
    students: plan.students,
    willCreate: plan.toCreate.length,
    totalAmount: plan.toCreate.reduce((sum, candidate) => sum + candidate.amount, 0),
    alreadyHaveDue: plan.skipped.filter((entry) => entry.reason === 'has_due').length,
    zeroAmount: plan.skipped.filter((entry) => entry.reason === 'zero_amount').length,
    withEmail: plan.toCreate.filter((candidate) => candidate.emails.length > 0).length,
  };
}

// The QR code the new dues will show: the one uploaded with this reminder, or a copy of
// the one in Settings. It is always a file of its own, so replacing the QR code in
// Settings later never changes a due that is already out.
async function qrForReminder(
  uploaded: Buffer | undefined,
  settingsQr: StoredPicture | null,
): Promise<StoredPicture | null> {
  if (uploaded) return saveQrPicture(uploaded);
  if (!settingsQr) return null;
  try {
    const data = await readFile(privateFilePath(settingsQr.key));
    return {
      key: await savePrivateFile('upi', 'webp', data),
      width: settingsQr.width,
      height: settingsQr.height,
    };
  } catch {
    // The file in Settings is gone. The dues then show the UPI ID alone.
    return null;
  }
}

const payLink = (dueId: Types.ObjectId): string => `/student/fees/${String(dueId)}`;

export async function sendReminder(
  input: FeeReminderInput,
  qrFile: Buffer | undefined,
  actor: Actor,
): Promise<FeeReminderResult> {
  const plan = await planReminder(input);
  if (plan.students === 0) {
    throw new AppError(
      400,
      'NO_RECIPIENTS',
      'No active student matches this choice, so there is nobody to ask.',
    );
  }

  const label =
    input.feeType === 'monthly' && input.period ? monthlyFeeLabel(input.period) : input.label;
  const result: FeeReminderResult = {
    notificationId: null,
    title: label,
    created: 0,
    totalAmount: 0,
    skipped: plan.skipped,
  };
  // Everyone already has this fee, or nobody has an amount: nothing to send.
  if (plan.toCreate.length === 0) return result;

  const upi = await getStoredUpi();
  if (!upi.id && !upi.qrImage && !qrFile) {
    throw new AppError(
      400,
      'UPI_NOT_SET',
      'Add your UPI ID or a QR code in Settings first, or upload a QR code with this reminder, so the students have something to pay with.',
    );
  }
  const qrImage = await qrForReminder(qrFile, upi.qrImage);

  const dueDateWords = formatIstDate(input.dueDate);
  const webOrigin = getEnv().WEB_ORIGIN;
  const body = [
    input.amountMode === 'fixed' && input.amount
      ? `${formatInr(input.amount)} is due by ${dueDateWords}.`
      : `Your fee is due by ${dueDateWords}.`,
    ...(input.message ? [input.message] : []),
  ].join('\n\n');

  try {
    return await withTransaction(async (session) => {
      const now = new Date();
      // The ids are made here, before saving, because each student's notification
      // carries a link to their own due.
      const dues = plan.toCreate.map((candidate) => ({
        _id: new Types.ObjectId(),
        candidate,
      }));

      const notification = await deliver(
        {
          kind: 'fee_reminder',
          title: label,
          body,
          audience: plan.audience,
          sendEmail: input.sendEmail,
          createdBy: actor.id,
          recipients: dues.map(({ _id, candidate }): DeliveryRecipient => ({
            userId: candidate.userId,
            name: candidate.name,
            emails: candidate.emails,
            link: payLink(_id),
            ...(input.sendEmail && candidate.emails.length > 0
              ? {
                  mail: feeReminderEmail({
                    to: candidate.emails,
                    studentName: candidate.name,
                    label,
                    amount: formatInr(candidate.amount),
                    dueDate: dueDateWords,
                    message: input.message,
                    again: false,
                    payLink: `${webOrigin}${payLink(_id)}`,
                  }),
                }
              : {}),
          })),
        },
        session,
      );

      const documents: Array<Partial<FeeDue> & { _id: Types.ObjectId }> = dues.map(
        ({ _id, candidate }) => ({
          _id,
          studentId: candidate.studentId,
          userId: candidate.userId,
          branchId: candidate.branchId,
          feeType: input.feeType,
          period: input.feeType === 'monthly' ? (input.period ?? null) : null,
          month:
            input.feeType === 'monthly' && input.period ? input.period : input.dueDate.slice(0, 7),
          label,
          amount: candidate.amount,
          dueDate: input.dueDate,
          message: input.message,
          upi: { id: upi.id, payeeName: upi.payeeName, qrImage },
          reminderId: notification._id,
          status: 'pending',
          countsForMonth: input.feeType === 'monthly',
          lastRemindedAt: now,
          createdBy: new Types.ObjectId(actor.id),
        }),
      );
      await FeeDueModel.insertMany(documents, { session });

      const totalAmount = plan.toCreate.reduce((sum, candidate) => sum + candidate.amount, 0);
      await recordAudit(
        {
          actorId: actor.id,
          action: 'fee_reminder.sent',
          entity: 'notification',
          entityId: String(notification._id),
          summary: `Asked ${plan.audience.label} for "${label}": ${dues.length === 1 ? '1 fee' : `${dues.length} fees`}, ${formatInr(totalAmount)} in all${input.sendEmail ? ', also by email' : ''}.`,
          ip: actor.ip,
        },
        session,
      );

      // Fee pages that are open show the new due at once.
      afterCommit(session, () => {
        for (const { _id, candidate } of dues) {
          realtime.toUser(String(candidate.userId), 'payment:updated', {
            dueId: String(_id),
            status: 'pending',
          });
        }
      });

      return {
        ...result,
        notificationId: String(notification._id),
        created: dues.length,
        totalAmount,
      };
    });
  } catch (error) {
    // Nothing was saved, so do not leave the QR picture behind.
    if (qrImage) await deletePrivateFile(qrImage.key);
    // Another reminder for the same month was saved a moment ago.
    if (isDuplicateKeyError(error)) {
      throw new AppError(
        409,
        'DUE_EXISTS',
        'Some of these students were given a fee for this month a moment ago. Check the list and send again.',
      );
    }
    throw error;
  }
}

// "Remind unpaid": tells the students of the chosen dues again. Dues that are no longer
// waiting to be paid are left out. A student with several chosen dues gets one message.
export async function remindUnpaid(
  input: FeeDueRemindInput,
  actor: Actor,
): Promise<FeeDueRemindResult> {
  const dues = await FeeDueModel.find({ _id: { $in: input.dueIds }, status: 'pending' })
    .sort({ dueDate: 1 })
    .lean();
  const [users, students] = await Promise.all([
    UserModel.find(
      { _id: { $in: dues.map((due) => due.userId) }, role: 'student', status: 'active' },
      { name: 1, email: 1 },
    ).lean(),
    StudentModel.find({ _id: { $in: dues.map((due) => due.studentId) } }, { parent: 1 }).lean(),
  ]);
  const userById = new Map(users.map((user) => [String(user._id), user]));
  const studentById = new Map(students.map((student) => [String(student._id), student]));

  // Group the dues by the student they belong to.
  const byUser = new Map<string, typeof dues>();
  for (const due of dues) {
    if (!userById.has(String(due.userId))) continue;
    const list = byUser.get(String(due.userId)) ?? [];
    list.push(due);
    byUser.set(String(due.userId), list);
  }
  const reminded = [...byUser.values()].flat();
  if (reminded.length === 0) return { reminded: 0, skipped: input.dueIds.length };

  const labels = new Set(reminded.map((due) => due.label));
  const [onlyLabel] = [...labels];
  const title = labels.size === 1 && onlyLabel ? `Reminder: ${onlyLabel}` : 'Reminder: fees to pay';
  const webOrigin = getEnv().WEB_ORIGIN;

  const recipients: DeliveryRecipient[] = [...byUser.entries()].flatMap(([userId, own]) => {
    const user = userById.get(userId);
    const [first] = own;
    if (!user || !first) return [];
    const student = studentById.get(String(first.studentId));
    const emails = student ? familyEmails(user, student) : [];
    // One due opens its own pay screen; several open the list.
    const link = own.length === 1 ? payLink(first._id) : '/student/fees';
    const total = own.reduce((sum, due) => sum + due.amount, 0);
    return [
      {
        userId: user._id,
        name: user.name,
        emails,
        link,
        ...(input.sendEmail && emails.length > 0
          ? {
              mail: feeReminderEmail({
                to: emails,
                studentName: user.name,
                label: own.length === 1 ? first.label : `${own.length} fees to pay`,
                amount: formatInr(total),
                // The list is sorted, so the first is the earliest due date.
                dueDate: formatIstDate(first.dueDate),
                message: '',
                again: true,
                payLink: `${webOrigin}${link}`,
              }),
            }
          : {}),
      },
    ];
  });

  await withTransaction(async (session) => {
    const notification = await deliver(
      {
        kind: 'fee_reminder',
        title,
        body: 'This fee is still waiting to be paid. Open it to see the amount and how to pay. If you have paid already, enter the transaction ID so the teacher can confirm it.',
        audience: {
          type: 'students',
          label: recipients.length === 1 ? '1 student' : `${recipients.length} students`,
          // One id for each student, however many of their dues were chosen.
          ids: [...byUser.values()].flatMap(([first]) => (first ? [first.studentId] : [])),
        },
        sendEmail: input.sendEmail,
        createdBy: actor.id,
        recipients,
      },
      session,
    );
    await FeeDueModel.updateMany(
      { _id: { $in: reminded.map((due) => due._id) } },
      { $set: { lastRemindedAt: new Date() } },
      { session },
    );
    await recordAudit(
      {
        actorId: actor.id,
        action: 'fee_due.reminded',
        entity: 'notification',
        entityId: String(notification._id),
        summary: `Reminded ${recipients.length === 1 ? '1 student' : `${recipients.length} students`} of ${reminded.length === 1 ? '1 unpaid fee' : `${reminded.length} unpaid fees`}${input.sendEmail ? ', also by email' : ''}.`,
        ip: actor.ip,
      },
      session,
    );
  });

  return { reminded: reminded.length, skipped: input.dueIds.length - reminded.length };
}
