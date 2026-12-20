import { z } from 'zod';
import { istDateSchema } from './appointments.js';
import { emptyAsUndefined, objectIdSchema, optionalTextSchema, textSchema } from './common.js';
import { audienceSchema } from './notifications.js';
import { paginationQuerySchema } from './pagination.js';

// Fees and payments.
//
// A "fee due" is one amount that one student owes: the fee for a month, or another fee
// such as an exam fee. A "payment" is one attempt to pay it: a UPI payment the student
// reports with its transaction ID, or cash the teacher writes down. There is no payment
// gateway: the teacher checks each UPI payment against her bank and verifies it by hand.
//
// All amounts are whole paise: 150000 is ₹1,500.00.

export const FEE_TYPES = ['monthly', 'other'] as const;
export const feeTypeSchema = z.enum(FEE_TYPES, 'Choose what the fee is for.');
export type FeeType = z.infer<typeof feeTypeSchema>;

// pending → submitted → paid. A rejected payment takes the due back to pending, and
// the teacher can cancel a pending due.
export const FEE_DUE_STATUSES = ['pending', 'submitted', 'paid', 'cancelled'] as const;
export const feeDueStatusSchema = z.enum(FEE_DUE_STATUSES);
export type FeeDueStatus = z.infer<typeof feeDueStatusSchema>;

export const FEE_DUE_STATUS_LABELS: Record<FeeDueStatus, string> = {
  pending: 'To pay',
  submitted: 'Being checked',
  paid: 'Paid',
  cancelled: 'Cancelled',
};

// submitted → verified or rejected. A cash payment starts as verified.
export const PAYMENT_STATUSES = ['submitted', 'verified', 'rejected'] as const;
export const paymentStatusSchema = z.enum(PAYMENT_STATUSES);
export type PaymentStatus = z.infer<typeof paymentStatusSchema>;

export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  submitted: 'Being checked',
  verified: 'Verified',
  rejected: 'Not accepted',
};

export const PAYMENT_MODES = ['upi', 'cash'] as const;
export const paymentModeSchema = z.enum(PAYMENT_MODES);
export type PaymentMode = z.infer<typeof paymentModeSchema>;

export const PAYMENT_MODE_LABELS: Record<PaymentMode, string> = {
  upi: 'UPI',
  cash: 'Cash',
};

// ---------- Months and amounts ----------

// The month a monthly fee is for: "2026-12".
export const feePeriodSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Choose a month.');

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

// "2026-12" becomes "December 2026".
export function formatFeePeriod(period: string): string {
  const [year = '', month = ''] = period.split('-');
  return `${MONTH_NAMES[Number(month) - 1] ?? month} ${year}`;
}

// What a monthly fee is called everywhere: on the pay screen, the receipt and the statement.
export function monthlyFeeLabel(period: string): string {
  return `Monthly fee for ${formatFeePeriod(period)}`;
}

// ₹1,00,000 in paise. Far above any real fee; it catches a slip of the keyboard.
export const MAX_FEE_AMOUNT = 1_00_00_000;

export const feeAmountSchema = z
  .number('Enter the amount.')
  .int('Enter the amount.')
  .min(100, 'The amount must be at least ₹1.')
  .max(MAX_FEE_AMOUNT, 'The amount can be at most ₹1,00,000.');

// ---------- UPI ----------

// A UPI ID looks like an email address without the dot part: "studyshack@okhdfcbank".
export const upiIdSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$/, 'Enter a UPI ID like name@bank.');

// The transaction ID a UPI app shows after paying (also called UTR or UPI reference):
// usually 12 digits, sometimes letters and digits. Spaces are dropped and letters are
// made capital, so the same ID typed two ways is still the same ID.
export const transactionIdSchema = z
  .string('Enter the transaction ID.')
  .transform((value) => value.replace(/\s+/g, '').toUpperCase())
  .pipe(
    z
      .string()
      .min(1, 'Enter the transaction ID.')
      .regex(
        /^[A-Z0-9]{8,35}$/,
        'Enter the transaction ID from your UPI app: 8 to 35 letters and digits.',
      ),
  );

// PUT /admin/settings/upi
export const upiSettingsInputSchema = z.object({
  id: emptyAsUndefined(upiIdSchema),
  // The name the student's UPI app shows before they pay.
  payeeName: textSchema('the name on the account', 2, 60),
});
export type UpiSettingsInput = z.infer<typeof upiSettingsInputSchema>;
export type UpiSettingsFormValues = z.input<typeof upiSettingsInputSchema>;

export const UPI_QR_MAX_MB = 5;
export const PAYMENT_SCREENSHOT_MAX_MB = 5;

// A private picture. `url` is under /api/v1 and the request must carry the login.
export const privatePictureSchema = z.object({
  url: z.string(),
  width: z.number(),
  height: z.number(),
});
export type PrivatePicture = z.infer<typeof privatePictureSchema>;

// GET /admin/settings/upi
export const upiSettingsSchema = z.object({
  id: z.string().nullable(),
  payeeName: z.string(),
  qr: privatePictureSchema.nullable(),
});
export type UpiSettings = z.infer<typeof upiSettingsSchema>;

// The link that opens a UPI app (GPay, PhonePe, Paytm and others) with the payee and
// the amount filled in. It needs no service of ours: phones know the "upi:" scheme.
export function buildUpiLink(input: {
  id: string;
  payeeName: string;
  // In paise.
  amount: number;
  note: string;
}): string {
  const query = [
    // The "@" is kept as it is: some apps do not decode it.
    `pa=${encodeURIComponent(input.id).replace('%40', '@')}`,
    `pn=${encodeURIComponent(input.payeeName)}`,
    `am=${(input.amount / 100).toFixed(2)}`,
    'cu=INR',
    `tn=${encodeURIComponent(input.note.slice(0, 50))}`,
  ];
  return `upi://pay?${query.join('&')}`;
}

// ---------- Fee reminders (admin) ----------

// "assigned": each student's own monthly total, from their courses.
// "fixed": the same amount for everyone.
export const AMOUNT_MODES = ['assigned', 'fixed'] as const;
export const amountModeSchema = z.enum(AMOUNT_MODES);
export type AmountMode = z.infer<typeof amountModeSchema>;

const reminderShape = {
  feeType: feeTypeSchema,
  // For a monthly fee.
  period: emptyAsUndefined(feePeriodSchema),
  // For another fee: "Exam fee".
  label: optionalTextSchema(80),
  amountMode: amountModeSchema,
  // For a fixed amount, in paise.
  amount: feeAmountSchema.nullable().optional(),
  dueDate: istDateSchema,
  message: optionalTextSchema(1000),
  // Also email it to each student's and parent's address.
  sendEmail: z.boolean().default(false),
};

interface ReminderFields {
  feeType: FeeType;
  period?: string | undefined;
  label: string;
  amountMode: AmountMode;
  amount?: number | null | undefined;
}

function checkReminder(value: ReminderFields, ctx: z.RefinementCtx): void {
  if (value.feeType === 'monthly' && !value.period) {
    ctx.addIssue({ code: 'custom', path: ['period'], message: 'Choose the month.' });
  }
  if (value.feeType === 'other') {
    if (value.label.length < 2) {
      ctx.addIssue({
        code: 'custom',
        path: ['label'],
        message: 'Say what the fee is for, such as "Exam fee".',
      });
    }
    if (value.amountMode !== 'fixed') {
      ctx.addIssue({
        code: 'custom',
        path: ['amountMode'],
        message: 'Enter one amount for this fee.',
      });
    }
  }
  if (value.amountMode === 'fixed' && (value.amount === null || value.amount === undefined)) {
    ctx.addIssue({ code: 'custom', path: ['amount'], message: 'Enter the amount.' });
  }
}

// The reminder as the compose form holds it. The audience is chosen beside it.
export const feeReminderFormSchema = z.object(reminderShape).superRefine(checkReminder);
export type FeeReminderFormValues = z.input<typeof feeReminderFormSchema>;

// POST /admin/fee-reminders. It is sent as a form with files: this object as JSON in the
// "payload" field, and optionally a QR picture for this reminder in "qr".
export const feeReminderInputSchema = z
  .object({ ...reminderShape, audience: audienceSchema })
  .superRefine(checkReminder);
export type FeeReminderInput = z.infer<typeof feeReminderInputSchema>;

// POST /admin/fee-reminders/preview: what sending would do, before it is sent.
export const feeReminderPreviewInputSchema = z.object({
  audience: audienceSchema,
  feeType: feeTypeSchema,
  period: emptyAsUndefined(feePeriodSchema),
  amountMode: amountModeSchema,
  amount: feeAmountSchema.nullable().optional(),
});
export type FeeReminderPreviewInput = z.infer<typeof feeReminderPreviewInputSchema>;

export const feeReminderPreviewSchema = z.object({
  // The audience in words: "CBSE-8-Mathematics".
  label: z.string(),
  // Active students the audience holds.
  students: z.number(),
  // How many dues would be created, and what they add up to (paise).
  willCreate: z.number(),
  totalAmount: z.number(),
  // Left out: they already have a fee for that month, or their amount would be ₹0.
  alreadyHaveDue: z.number(),
  zeroAmount: z.number(),
  // Of the ones who get a due, how many can be reached by email.
  withEmail: z.number(),
});
export type FeeReminderPreview = z.infer<typeof feeReminderPreviewSchema>;

export const FEE_SKIP_REASONS = ['has_due', 'zero_amount'] as const;
export type FeeSkipReason = (typeof FEE_SKIP_REASONS)[number];

export const feeReminderResultSchema = z.object({
  // The message that was sent, in the sent history. Null when nobody got a due.
  notificationId: z.string().nullable(),
  title: z.string(),
  created: z.number(),
  totalAmount: z.number(),
  skipped: z.array(
    z.object({
      studentId: z.string(),
      name: z.string(),
      admissionNo: z.string().nullable(),
      reason: z.enum(FEE_SKIP_REASONS),
    }),
  ),
});
export type FeeReminderResult = z.infer<typeof feeReminderResultSchema>;

// POST /admin/fee-dues/remind: remind the students of these unpaid dues again.
export const MAX_REMIND_DUES = 200;
export const feeDueRemindSchema = z.object({
  dueIds: z
    .array(objectIdSchema)
    .min(1, 'Choose at least one fee.')
    .max(MAX_REMIND_DUES, `Choose at most ${MAX_REMIND_DUES} fees at a time.`)
    .refine((ids) => new Set(ids).size === ids.length, {
      message: 'The same fee is listed twice.',
    }),
  sendEmail: z.boolean().default(false),
});
export type FeeDueRemindInput = z.infer<typeof feeDueRemindSchema>;

export const feeDueRemindResultSchema = z.object({
  reminded: z.number(),
  // Dues that are no longer waiting to be paid.
  skipped: z.number(),
});
export type FeeDueRemindResult = z.infer<typeof feeDueRemindResultSchema>;

// ---------- Payments ----------

export const paymentSchema = z.object({
  id: z.string(),
  feeDueId: z.string(),
  // What was paid for: "Monthly fee for December 2026".
  label: z.string(),
  // In paise.
  amount: z.number(),
  mode: paymentModeSchema,
  transactionId: z.string().nullable(),
  // The day the money was paid, in India: "2026-12-08".
  paidOn: z.string(),
  screenshot: privatePictureSchema.nullable(),
  // The teacher's note on a cash payment.
  note: z.string(),
  status: paymentStatusSchema,
  rejectReason: z.string().nullable(),
  submittedAt: z.string(),
  verifiedAt: z.string().nullable(),
  // Set once the payment is verified. The receipt is at `receiptUrl` (a PDF, under /api/v1).
  receiptNo: z.string().nullable(),
  receiptUrl: z.string().nullable(),
});
export type Payment = z.infer<typeof paymentSchema>;

// POST /me/fee-dues/:id/payments. Sent as a form with files: these fields as text, and
// optionally a screenshot of the payment in "screenshot".
export const paymentSubmitSchema = z.object({
  transactionId: transactionIdSchema,
  // The day it was paid. The server refuses a day in the future.
  paidOn: istDateSchema,
});
export type PaymentSubmitInput = z.infer<typeof paymentSubmitSchema>;
export type PaymentSubmitFormValues = z.input<typeof paymentSubmitSchema>;

// POST /admin/payments/:id/reject
export const paymentRejectSchema = z.object({
  // Shown to the student, so they know what to fix.
  reason: textSchema('a reason', 3, 300),
});
export type PaymentRejectInput = z.infer<typeof paymentRejectSchema>;

// POST /admin/fee-dues/:id/cash: cash received for a due that is waiting to be paid.
export const cashPaymentSchema = z.object({
  paidOn: istDateSchema,
  note: optionalTextSchema(300),
});
export type CashPaymentInput = z.infer<typeof cashPaymentSchema>;
export type CashPaymentFormValues = z.input<typeof cashPaymentSchema>;

// POST /admin/students/:id/cash-payments: cash received for a fee nobody asked for yet.
// The due and its payment are created together.
export const cashWithDueSchema = z
  .object({
    feeType: feeTypeSchema,
    period: emptyAsUndefined(feePeriodSchema),
    label: optionalTextSchema(80),
    amount: feeAmountSchema,
    paidOn: istDateSchema,
    note: optionalTextSchema(300),
  })
  .superRefine((value, ctx) => {
    if (value.feeType === 'monthly' && !value.period) {
      ctx.addIssue({ code: 'custom', path: ['period'], message: 'Choose the month.' });
    }
    if (value.feeType === 'other' && value.label.length < 2) {
      ctx.addIssue({
        code: 'custom',
        path: ['label'],
        message: 'Say what the fee is for, such as "Exam fee".',
      });
    }
  });
export type CashWithDueInput = z.infer<typeof cashWithDueSchema>;
export type CashWithDueFormValues = z.input<typeof cashWithDueSchema>;

// ---------- Fee dues ----------

// What the pay screen needs to pay with, as it was when the reminder was sent.
export const feeDueUpiSchema = z.object({
  id: z.string().nullable(),
  payeeName: z.string(),
  qr: privatePictureSchema.nullable(),
});

export const feeDueSchema = z.object({
  id: z.string(),
  feeType: feeTypeSchema,
  period: z.string().nullable(),
  label: z.string(),
  // In paise.
  amount: z.number(),
  // A calendar day in India: "2026-12-10".
  dueDate: z.string(),
  message: z.string(),
  status: feeDueStatusSchema,
  // Still to pay, and the due date has passed.
  overdue: z.boolean(),
  upi: feeDueUpiSchema,
  createdAt: z.string(),
  paidAt: z.string().nullable(),
  // The newest payment made for this due, whatever became of it.
  payment: paymentSchema.nullable(),
});
export type FeeDue = z.infer<typeof feeDueSchema>;

const feeStudentSchema = z.object({
  // The student record's id, as in /admin/students/:id.
  id: z.string(),
  name: z.string(),
  admissionNo: z.string().nullable(),
  branchName: z.string(),
});

export const adminFeeDueSchema = feeDueSchema.extend({
  student: feeStudentSchema,
  lastRemindedAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
});
export type AdminFeeDue = z.infer<typeof adminFeeDueSchema>;

export const adminPaymentSchema = paymentSchema.extend({
  student: feeStudentSchema,
  // What the due asks for, to hold against what was paid.
  due: z.object({ amount: z.number(), dueDate: z.string(), status: feeDueStatusSchema }),
  verifiedByName: z.string().nullable(),
});
export type AdminPayment = z.infer<typeof adminPaymentSchema>;

export const feeDueIdParamsSchema = z.object({ id: objectIdSchema });
export const paymentIdParamsSchema = z.object({ id: objectIdSchema });

// PATCH /admin/fee-dues/:id: only while the due is waiting to be paid.
export const feeDueUpdateSchema = z.object({
  amount: feeAmountSchema,
  dueDate: istDateSchema,
});
export type FeeDueUpdateInput = z.infer<typeof feeDueUpdateSchema>;
export type FeeDueUpdateFormValues = z.input<typeof feeDueUpdateSchema>;

// POST /admin/fee-dues/:id/cancel
export const feeDueCancelSchema = z.object({ reason: optionalTextSchema(300) });
export type FeeDueCancelInput = z.infer<typeof feeDueCancelSchema>;

const dueFilters = {
  // Matches the student's name and admission number.
  q: emptyAsUndefined(z.string().trim().max(80)),
  branchId: emptyAsUndefined(objectIdSchema),
  courseId: emptyAsUndefined(objectIdSchema),
  studentId: emptyAsUndefined(objectIdSchema),
  // The month the fee belongs to: "2026-12".
  month: emptyAsUndefined(feePeriodSchema),
  status: emptyAsUndefined(feeDueStatusSchema),
  // "true": only dues still to pay whose due date has passed.
  overdue: emptyAsUndefined(z.enum(['true', 'false'])),
};

// GET /admin/fee-dues?q=&branchId=&courseId=&studentId=&month=&status=&overdue=&page=
export const adminFeeDueListQuerySchema = paginationQuerySchema.extend(dueFilters);
export type AdminFeeDueListQuery = z.infer<typeof adminFeeDueListQuerySchema>;

// GET /admin/fee-dues/totals, with the same filters as the list.
export const feeDueTotalsQuerySchema = z.object(dueFilters);
export type FeeDueTotalsQuery = z.infer<typeof feeDueTotalsQuerySchema>;

const countAndAmount = z.object({ count: z.number(), amount: z.number() });

export const feeDueTotalsSchema = z.object({
  pending: countAndAmount,
  submitted: countAndAmount,
  paid: countAndAmount,
  cancelled: countAndAmount,
  // A part of "pending": the ones past their due date.
  overdue: countAndAmount,
});
export type FeeDueTotals = z.infer<typeof feeDueTotalsSchema>;

// GET /admin/fee-dues/months?branchId=&months=
export const feeMonthsQuerySchema = z.object({
  branchId: emptyAsUndefined(objectIdSchema),
  months: z.coerce.number().int().min(1).max(24).default(6),
});
export type FeeMonthsQuery = z.infer<typeof feeMonthsQuerySchema>;

// One month's fees: what was asked for, what has come in and what is still open.
export const feeMonthSchema = z.object({
  month: z.string(),
  billed: z.number(),
  collected: z.number(),
  outstanding: z.number(),
  dues: z.number(),
});
export type FeeMonth = z.infer<typeof feeMonthSchema>;

// GET /admin/payments?status=&studentId=&page=
export const adminPaymentListQuerySchema = paginationQuerySchema.extend({
  status: emptyAsUndefined(paymentStatusSchema),
  studentId: emptyAsUndefined(objectIdSchema),
});
export type AdminPaymentListQuery = z.infer<typeof adminPaymentListQuerySchema>;

// GET /admin/payments/count: payments waiting to be checked, for the menu badge.
export const paymentCountSchema = z.object({ submitted: z.number() });
export type PaymentCount = z.infer<typeof paymentCountSchema>;

// ---------- The student's side ----------

// GET /me/fee-dues?status=open|closed&page=
// "open" is what still needs attention: to pay, or being checked.
export const myFeeDueListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(['open', 'closed']).default('open'),
});
export type MyFeeDueListQuery = z.infer<typeof myFeeDueListQuerySchema>;

// GET /me/fee-summary: the numbers for the menu badge and the dashboard.
export const myFeeSummarySchema = z.object({
  // Dues waiting to be paid, and what they add up to (paise).
  toPay: countAndAmount,
  overdue: z.number(),
  beingChecked: z.number(),
  // The earliest due date among the dues to pay.
  nextDueDate: z.string().nullable(),
});
export type MyFeeSummary = z.infer<typeof myFeeSummarySchema>;

// GET /me/payments?page=
export const myPaymentListQuerySchema = paginationQuerySchema;
export type MyPaymentListQuery = z.infer<typeof myPaymentListQuerySchema>;

// GET /me/statement.pdf?from=&to=  and  GET /admin/students/:id/statement.pdf?from=&to=
// Dues whose due date falls in the range. Left out, the range is India's financial
// year (1 April to 31 March) that today is in.
export const statementQuerySchema = z
  .object({
    from: emptyAsUndefined(istDateSchema),
    to: emptyAsUndefined(istDateSchema),
  })
  .refine((value) => !value.from || !value.to || value.from <= value.to, {
    path: ['to'],
    message: 'The end date cannot be before the start date.',
  });
export type StatementQuery = z.infer<typeof statementQuerySchema>;

// The financial year a day is in, as a date range: 8 Dec 2026 is in 1 Apr 2026 – 31 Mar 2027.
export function financialYearOf(date: string): { from: string; to: string } {
  const year = Number(date.slice(0, 4));
  const start = date.slice(5, 7) >= '04' ? year : year - 1;
  return { from: `${start}-04-01`, to: `${start + 1}-03-31` };
}

// ---------- Live updates ----------

// Sent when a due changed: a payment was submitted, verified or rejected, cash was
// recorded, or the teacher changed or cancelled the due.
export interface FeeDueChange {
  dueId: string;
  status: FeeDueStatus;
}
