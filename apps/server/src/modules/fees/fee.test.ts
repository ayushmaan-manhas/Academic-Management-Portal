import type { Express } from 'express';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  AdminFeeDue,
  AdminPayment,
  FeeDue as FeeDueView,
  FeeDueRemindResult,
  FeeDueTotals,
  FeeMonth,
  FeeReminderPreview,
  FeeReminderResult,
  InboxItem as InboxItemView,
  MyFeeSummary,
  Payment as PaymentView,
  UpiSettings,
} from '@study-shack/shared';
import { createApp } from '../../app.js';
import { JobModel } from '../../jobs/job.model.js';
import { addDays, istDateOf } from '../../lib/dates.js';
import { numberInWords, rupeesInWords } from '../../lib/money.js';
import {
  adminToken,
  bearer,
  createBranch,
  createUser,
  signIn,
  type Envelope,
} from '../../test/factories.js';
import { startTestDatabase, stopTestDatabase } from '../../test/mongo.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { BranchModel } from '../branches/branch.model.js';
import { CourseModel } from '../courses/course.model.js';
import { InboxModel, NotificationModel } from '../notifications/notification.model.js';
import { SettingsModel } from '../settings/settings.model.js';
import { CounterModel } from '../students/counter.model.js';
import { EnrollmentModel } from '../students/enrollment.model.js';
import { StudentModel } from '../students/student.model.js';
import { UserModel, type UserDocument } from '../users/user.model.js';
import { FeeDueModel } from './fee-due.model.js';
import { PaymentModel } from './payment.model.js';

let app: Express;
let branchId: string;
let admin: string;

const today = istDateOf(new Date());
const year = today.slice(0, 4);
// A month that is always in the future, so its due date never counts as overdue.
const PERIOD = `${Number(year) + 1}-01`;
const DUE_DATE = `${Number(year) + 1}-01-10`;

beforeAll(async () => {
  await startTestDatabase();
  await Promise.all([
    UserModel.init(),
    StudentModel.init(),
    InboxModel.init(),
    FeeDueModel.init(),
    PaymentModel.init(),
  ]);
  app = createApp();
});

afterAll(async () => {
  await stopTestDatabase();
});

beforeEach(async () => {
  await Promise.all([
    UserModel.deleteMany({}),
    StudentModel.deleteMany({}),
    EnrollmentModel.deleteMany({}),
    CourseModel.deleteMany({}),
    BranchModel.deleteMany({}),
    NotificationModel.deleteMany({}),
    InboxModel.deleteMany({}),
    JobModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
    FeeDueModel.deleteMany({}),
    PaymentModel.deleteMany({}),
    SettingsModel.deleteMany({}),
    CounterModel.deleteMany({}),
  ]);
  branchId = (await createBranch({ name: 'Sector 17' })).id;
  admin = await adminToken(app);
  // Most tests need somewhere to pay: the academy's UPI ID.
  await setUpi();
});

// ---------- Helpers ----------

interface TestStudent {
  // The student record's id.
  id: string;
  user: UserDocument;
  token: string;
}

async function createStudent(
  options: {
    name?: string;
    branchId?: string;
    email?: string | null;
    parentEmail?: string | null;
    // Monthly fees, one for each course the student is in. In paise.
    fees?: number[];
  } = {},
): Promise<TestStudent> {
  const user = await createUser({
    ...(options.name ? { name: options.name } : {}),
    status: 'active',
    email: options.email ?? null,
  });
  const student = await StudentModel.create({
    userId: user._id,
    branchId: options.branchId ?? branchId,
    admissionNo: `SS-${year}-${String(user.username).replace(/\D/g, '').padStart(4, '0')}`,
    board: 'CBSE',
    classLevel: '8',
    school: 'DAV Public School',
    dateOfBirth: '2012-08-21',
    subjects: 'Maths',
    address: {
      line1: '12 Model Town',
      area: 'Sector 17',
      city: 'Chandigarh',
      state: 'Chandigarh',
      pincode: '160017',
    },
    parent: {
      name: 'Anita Sharma',
      relation: 'mother',
      phone: '9876543210',
      email: options.parentEmail ?? null,
    },
  });
  for (const fee of options.fees ?? [150000]) {
    const course = await createCourse();
    await EnrollmentModel.create({
      studentId: student._id,
      courseId: course._id,
      branchId: student.branchId,
      monthlyFee: fee,
      startDate: '2026-04-01',
      isActive: true,
    });
  }
  return { id: student.id, user, token: (await signIn(app, user.username)).accessToken };
}

let courses = 0;

async function createCourse() {
  courses += 1;
  const name = `CBSE-8-Subject ${courses}`;
  return CourseModel.create({
    board: 'CBSE',
    classLevel: '8',
    subject: `Subject ${courses}`,
    name,
    nameKey: name.toLowerCase(),
    branchIds: [branchId],
  });
}

async function setUpi(id = 'studyshack@okhdfcbank'): Promise<void> {
  const res = await request(app)
    .put('/api/v1/admin/settings/upi')
    .set(bearer(admin))
    .send({ id, payeeName: 'The Study Shack' });
  expect(res.status).toBe(200);
}

const picture = (): Promise<Buffer> =>
  sharp({ create: { width: 320, height: 320, channels: 3, background: '#ffffff' } })
    .png()
    .toBuffer();

const monthly = (audience: Record<string, unknown>, overrides: Record<string, unknown> = {}) => ({
  audience,
  feeType: 'monthly',
  period: PERIOD,
  label: '',
  amountMode: 'assigned',
  amount: null,
  dueDate: DUE_DATE,
  message: 'Please pay by the 10th.',
  sendEmail: false,
  ...overrides,
});

function sendReminder(payload: Record<string, unknown>, qr?: Buffer) {
  const req = request(app)
    .post('/api/v1/admin/fee-reminders')
    .set(bearer(admin))
    .field('payload', JSON.stringify(payload));
  if (qr) req.attach('qr', qr, 'qr.png');
  return req;
}

async function remind(payload: Record<string, unknown>, qr?: Buffer): Promise<FeeReminderResult> {
  const res = await sendReminder(payload, qr);
  if (res.status !== 201) throw new Error(`The reminder failed: ${res.status} ${res.text}`);
  return (res.body as Envelope<FeeReminderResult>).data as FeeReminderResult;
}

async function myDues(student: TestStudent, query = ''): Promise<FeeDueView[]> {
  const res = await request(app).get(`/api/v1/me/fee-dues${query}`).set(bearer(student.token));
  expect(res.status).toBe(200);
  return (res.body as Envelope<FeeDueView[]>).data ?? [];
}

// Asks one student for this month's fee and gives back their due.
async function dueFor(
  student: TestStudent,
  payload?: Record<string, unknown>,
): Promise<FeeDueView> {
  await remind(payload ?? monthly({ type: 'student', studentId: student.id }));
  const [due] = await myDues(student);
  if (!due) throw new Error('The student has no due.');
  return due;
}

function submit(student: TestStudent, dueId: string, transactionId: string, paidOn = today) {
  return request(app)
    .post(`/api/v1/me/fee-dues/${dueId}/payments`)
    .set(bearer(student.token))
    .field('transactionId', transactionId)
    .field('paidOn', paidOn);
}

// Submits a payment and gives back the payment's id.
async function submitted(student: TestStudent, dueId: string, transactionId: string) {
  const res = await submit(student, dueId, transactionId);
  if (res.status !== 201) throw new Error(`Submitting failed: ${res.status} ${res.text}`);
  const due = (res.body as Envelope<FeeDueView>).data as FeeDueView;
  if (!due.payment) throw new Error('The due has no payment.');
  return due.payment.id;
}

const verify = (paymentId: string) =>
  request(app).post(`/api/v1/admin/payments/${paymentId}/verify`).set(bearer(admin));

const reject = (paymentId: string, reason = 'No such transaction in the bank statement.') =>
  request(app)
    .post(`/api/v1/admin/payments/${paymentId}/reject`)
    .set(bearer(admin))
    .send({ reason });

async function inboxOf(token: string): Promise<InboxItemView[]> {
  const res = await request(app).get('/api/v1/me/notifications').set(bearer(token));
  expect(res.status).toBe(200);
  return (res.body as Envelope<InboxItemView[]>).data ?? [];
}

const emailsTo = async (address: string) =>
  (await JobModel.find({ 'payload.to': address }).lean()).map(
    (job) => job.payload as { subject: string; text: string },
  );

// ---------- Amounts in words ----------

describe('amounts in words', () => {
  it('writes numbers the Indian way, with lakhs and crores', () => {
    expect(numberInWords(0)).toBe('Zero');
    expect(numberInWords(19)).toBe('Nineteen');
    expect(numberInWords(40)).toBe('Forty');
    expect(numberInWords(101)).toBe('One Hundred One');
    expect(numberInWords(1500)).toBe('One Thousand Five Hundred');
    expect(numberInWords(100000)).toBe('One Lakh');
    expect(numberInWords(1234567)).toBe(
      'Twelve Lakh Thirty Four Thousand Five Hundred Sixty Seven',
    );
    expect(numberInWords(10000000)).toBe('One Crore');
    expect(numberInWords(1250000000)).toBe('One Hundred Twenty Five Crore');
  });

  it('writes rupees and paise as a receipt does', () => {
    expect(rupeesInWords(150000)).toBe('Rupees One Thousand Five Hundred Only');
    expect(rupeesInWords(150050)).toBe('Rupees One Thousand Five Hundred and Fifty Paise Only');
    expect(rupeesInWords(5)).toBe('Rupees Zero and Five Paise Only');
    expect(() => rupeesInWords(1.5)).toThrow();
  });
});

// ---------- Settings ----------

describe('UPI settings', () => {
  it('keeps the UPI ID and the QR code, which only the admin can fetch', async () => {
    const student = await createStudent();
    const bad = await request(app)
      .put('/api/v1/admin/settings/upi')
      .set(bearer(admin))
      .send({ id: 'not a upi id', payeeName: 'The Study Shack' });
    expect(bad.status).toBe(400);
    expect((bad.body as Envelope).error?.fields?.id).toBeDefined();

    const uploaded = await request(app)
      .put('/api/v1/admin/settings/upi-qr')
      .set(bearer(admin))
      .attach('qr', await picture(), 'qr.png');
    expect(uploaded.status).toBe(200);
    const settings = (uploaded.body as Envelope<UpiSettings>).data as UpiSettings;
    expect(settings.id).toBe('studyshack@okhdfcbank');
    expect(settings.qr?.url).toMatch(/^\/files\/settings\/upi-qr/);

    const file = await request(app).get('/api/v1/files/settings/upi-qr').set(bearer(admin));
    expect(file.status).toBe(200);
    expect(file.headers['content-type']).toBe('image/webp');
    const asStudent = await request(app)
      .get('/api/v1/files/settings/upi-qr')
      .set(bearer(student.token));
    expect(asStudent.status).toBe(403);
    expect(
      (await request(app).put('/api/v1/admin/settings/upi').set(bearer(student.token)).send({}))
        .status,
    ).toBe(403);

    const removed = await request(app).delete('/api/v1/admin/settings/upi-qr').set(bearer(admin));
    expect((removed.body as Envelope<UpiSettings>).data?.qr).toBeNull();
    expect(await AuditLogModel.countDocuments({ action: /^settings\.upi/ })).toBe(3);
  });
});

// ---------- Fee reminders ----------

describe('a fee reminder', () => {
  it('gives each student one due for their own monthly total, and skips ₹0', async () => {
    const asha = await createStudent({ name: 'Asha', fees: [150000, 100000] });
    const bela = await createStudent({ name: 'Bela', fees: [200000] });
    const noCourses = await createStudent({ name: 'Chitra', fees: [] });
    const audience = { type: 'branch', branchId };

    const previewRes = await request(app)
      .post('/api/v1/admin/fee-reminders/preview')
      .set(bearer(admin))
      .send({ audience, feeType: 'monthly', period: PERIOD, amountMode: 'assigned' });
    expect((previewRes.body as Envelope<FeeReminderPreview>).data).toMatchObject({
      students: 3,
      willCreate: 2,
      totalAmount: 450000,
      alreadyHaveDue: 0,
      zeroAmount: 1,
    });

    const result = await remind(monthly(audience));
    expect(result).toMatchObject({ created: 2, totalAmount: 450000 });
    expect(result.skipped).toEqual([
      expect.objectContaining({ studentId: noCourses.id, reason: 'zero_amount' }),
    ]);

    const [ashaDue] = await myDues(asha);
    expect(ashaDue).toMatchObject({
      feeType: 'monthly',
      period: PERIOD,
      label: `Monthly fee for January ${Number(year) + 1}`,
      amount: 250000,
      dueDate: DUE_DATE,
      status: 'pending',
      overdue: false,
      message: 'Please pay by the 10th.',
      upi: { id: 'studyshack@okhdfcbank', payeeName: 'The Study Shack', qr: null },
    });
    expect((await myDues(bela))[0]?.amount).toBe(200000);
    expect(await myDues(noCourses)).toEqual([]);

    // Each student's notification opens their own due.
    const [note] = await inboxOf(asha.token);
    expect(note).toMatchObject({ kind: 'fee_reminder', link: `/student/fees/${ashaDue?.id}` });
    expect(await AuditLogModel.countDocuments({ action: 'fee_reminder.sent' })).toBe(1);
  });

  it('never gives a student two fees for the same month', async () => {
    const asha = await createStudent({ name: 'Asha' });
    const bela = await createStudent({ name: 'Bela' });
    await remind(monthly({ type: 'student', studentId: asha.id }));

    // The second reminder reaches both, but only Bela is new.
    const second = await remind(monthly({ type: 'branch', branchId }));
    expect(second.created).toBe(1);
    expect(second.skipped).toEqual([
      expect.objectContaining({ studentId: asha.id, reason: 'has_due' }),
    ]);
    expect(await FeeDueModel.countDocuments({ studentId: asha.id })).toBe(1);
    expect(await FeeDueModel.countDocuments({ studentId: bela.id })).toBe(1);

    // Sending it again creates nothing, and sends no message.
    const third = await remind(monthly({ type: 'branch', branchId }));
    expect(third).toMatchObject({ created: 0, notificationId: null });
    expect(await inboxOf(asha.token)).toHaveLength(1);

    // The database itself refuses a second one, whatever the code above it does.
    const existing = await FeeDueModel.findOne({ studentId: asha.id }).lean();
    await expect(
      FeeDueModel.create({ ...existing, _id: undefined, createdAt: undefined }),
    ).rejects.toMatchObject({ code: 11000 });

    // Another month is fine.
    const other = await remind(
      monthly(
        { type: 'student', studentId: asha.id },
        { period: `${Number(year) + 1}-02`, dueDate: `${Number(year) + 1}-02-10` },
      ),
    );
    expect(other.created).toBe(1);
  });

  it('lets a cancelled monthly fee be asked for again', async () => {
    const asha = await createStudent();
    const due = await dueFor(asha);
    const cancelled = await request(app)
      .post(`/api/v1/admin/fee-dues/${due.id}/cancel`)
      .set(bearer(admin))
      .send({ reason: 'Wrong month.' });
    expect((cancelled.body as Envelope<AdminFeeDue>).data).toMatchObject({
      status: 'cancelled',
      cancelReason: 'Wrong month.',
    });

    const again = await remind(monthly({ type: 'student', studentId: asha.id }));
    expect(again.created).toBe(1);
    expect((await myDues(asha)).map((item) => item.status)).toEqual(['pending']);
    expect((await myDues(asha, '?status=closed')).map((item) => item.status)).toEqual([
      'cancelled',
    ]);
  });

  it('asks for another fee with one fixed amount, and can email it', async () => {
    const asha = await createStudent({ email: 'asha@example.com', parentEmail: 'mum@example.com' });
    const result = await remind(
      monthly(
        { type: 'student', studentId: asha.id },
        {
          feeType: 'other',
          period: '',
          label: 'Exam fee',
          amountMode: 'fixed',
          amount: 50000,
          sendEmail: true,
        },
      ),
    );
    expect(result).toMatchObject({ title: 'Exam fee', created: 1, totalAmount: 50000 });
    const [due] = await myDues(asha);
    expect(due).toMatchObject({ feeType: 'other', period: null, label: 'Exam fee', amount: 50000 });

    // One queued email for the family, carrying the amount and a link to the pay screen.
    const [mail] = await emailsTo('mum@example.com');
    expect(mail?.subject).toBe('Exam fee | The Study Shack');
    expect(mail?.text).toContain('₹500');
    expect(mail?.text).toContain(`/student/fees/${due?.id}`);
    expect(await JobModel.countDocuments({})).toBe(1);

    // The same fee can be asked for twice: only monthly fees are one a month.
    await remind(
      monthly(
        { type: 'student', studentId: asha.id },
        { feeType: 'other', period: '', label: 'Exam fee', amountMode: 'fixed', amount: 50000 },
      ),
    );
    expect(await myDues(asha)).toHaveLength(2);
  });

  it('checks the form', async () => {
    const asha = await createStudent();
    const audience = { type: 'student', studentId: asha.id };
    const fieldsOf = async (payload: Record<string, unknown>) => {
      const res = await sendReminder(payload);
      expect(res.status).toBe(400);
      return Object.keys((res.body as Envelope).error?.fields ?? {});
    };
    expect(await fieldsOf(monthly(audience, { period: '' }))).toEqual(['period']);
    expect(await fieldsOf(monthly(audience, { feeType: 'other', period: '' }))).toEqual([
      'label',
      'amountMode',
    ]);
    expect(await fieldsOf(monthly(audience, { amountMode: 'fixed' }))).toEqual(['amount']);
    expect(await fieldsOf(monthly(audience, { amountMode: 'fixed', amount: 50 }))).toEqual([
      'amount',
    ]);
    expect(await fieldsOf(monthly(audience, { dueDate: '2026-02-31' }))).toEqual(['dueDate']);

    // An audience that holds nobody.
    const empty = await createBranch({ name: 'Empty' });
    const nobody = await sendReminder(monthly({ type: 'branch', branchId: empty.id }));
    expect((nobody.body as Envelope).error?.code).toBe('NO_RECIPIENTS');
    expect(await FeeDueModel.countDocuments({})).toBe(0);
  });

  it('needs somewhere to pay, and gives each reminder its own copy of the QR code', async () => {
    const asha = await createStudent({ name: 'Asha' });
    const bela = await createStudent({ name: 'Bela' });
    await SettingsModel.updateOne({ key: 'main' }, { $set: { 'upi.id': null } });
    const refused = await sendReminder(monthly({ type: 'student', studentId: asha.id }));
    expect(refused.status).toBe(400);
    expect((refused.body as Envelope).error?.code).toBe('UPI_NOT_SET');

    // A QR code uploaded with the reminder is enough.
    await remind(monthly({ type: 'student', studentId: asha.id }), await picture());
    const [due] = await myDues(asha);
    expect(due?.upi).toMatchObject({ id: null, qr: { url: `/files/fee-dues/${due?.id}/qr` } });

    const own = await request(app).get(`/api/v1${due?.upi.qr?.url}`).set(bearer(asha.token));
    expect(own.status).toBe(200);
    expect(own.headers['content-type']).toBe('image/webp');
    expect((await request(app).get(`/api/v1${due?.upi.qr?.url}`).set(bearer(admin))).status).toBe(
      200,
    );
    // Another student is told the same as for a file that does not exist.
    const other = await request(app).get(`/api/v1${due?.upi.qr?.url}`).set(bearer(bela.token));
    expect(other.status).toBe(404);
    expect((await request(app).get(`/api/v1${due?.upi.qr?.url}`)).status).toBe(401);

    // The QR code in Settings is copied onto the due: replacing it later changes nothing.
    await request(app)
      .put('/api/v1/admin/settings/upi-qr')
      .set(bearer(admin))
      .attach('qr', await picture(), 'qr.png');
    await remind(monthly({ type: 'student', studentId: bela.id }));
    const settings = await SettingsModel.findOne({ key: 'main' }).lean();
    const belaDue = await FeeDueModel.findOne({ studentId: bela.id }).lean();
    expect(belaDue?.upi.qrImage?.key).toBeDefined();
    expect(belaDue?.upi.qrImage?.key).not.toBe(settings?.upi?.qrImage?.key);
    await request(app).delete('/api/v1/admin/settings/upi-qr').set(bearer(admin));
    const [belaView] = await myDues(bela);
    expect(
      (await request(app).get(`/api/v1${belaView?.upi.qr?.url}`).set(bearer(bela.token))).status,
    ).toBe(200);
  });

  it('is for the admin only', async () => {
    const asha = await createStudent();
    const payload = JSON.stringify(monthly({ type: 'student', studentId: asha.id }));
    const asStudent = await request(app)
      .post('/api/v1/admin/fee-reminders')
      .set(bearer(asha.token))
      .field('payload', payload);
    expect(asStudent.status).toBe(403);
    expect(
      (await request(app).post('/api/v1/admin/fee-reminders').field('payload', payload)).status,
    ).toBe(401);
    expect((await request(app).get('/api/v1/admin/fee-dues').set(bearer(asha.token))).status).toBe(
      403,
    );
    expect((await request(app).get('/api/v1/admin/payments').set(bearer(asha.token))).status).toBe(
      403,
    );
  });
});

// ---------- The student's side ----------

describe("a student's fees", () => {
  it("shows their own dues only: another student's due is not found", async () => {
    const asha = await createStudent({ name: 'Asha' });
    const bela = await createStudent({ name: 'Bela' });
    const ashaDue = await dueFor(asha);
    const belaDue = await dueFor(bela);

    expect((await myDues(asha)).map((due) => due.id)).toEqual([ashaDue.id]);
    const own = await request(app).get(`/api/v1/me/fee-dues/${ashaDue.id}`).set(bearer(asha.token));
    expect(own.status).toBe(200);
    const others = await request(app)
      .get(`/api/v1/me/fee-dues/${belaDue.id}`)
      .set(bearer(asha.token));
    expect(others.status).toBe(404);
    expect((others.body as Envelope).error?.code).toBe('FEE_DUE_NOT_FOUND');

    // Paying someone else's due is refused the same way, and nothing is saved.
    const paid = await submit(asha, belaDue.id, '412345678901');
    expect(paid.status).toBe(404);
    expect(await PaymentModel.countDocuments({})).toBe(0);

    const summary = await request(app).get('/api/v1/me/fee-summary').set(bearer(asha.token));
    expect((summary.body as Envelope<MyFeeSummary>).data).toEqual({
      toPay: { count: 1, amount: 150000 },
      overdue: 0,
      beingChecked: 0,
      nextDueDate: DUE_DATE,
    });
    // The admin has no fees of her own.
    expect((await request(app).get('/api/v1/me/fee-dues').set(bearer(admin))).status).toBe(403);
  });

  it('marks a due as overdue once its date has passed', async () => {
    const asha = await createStudent();
    const yesterday = addDays(today, -1);
    const due = await dueFor(
      asha,
      monthly(
        { type: 'student', studentId: asha.id },
        { period: yesterday.slice(0, 7), dueDate: yesterday },
      ),
    );
    expect(due.overdue).toBe(true);
    const summary = await request(app).get('/api/v1/me/fee-summary').set(bearer(asha.token));
    expect((summary.body as Envelope<MyFeeSummary>).data?.overdue).toBe(1);
  });
});

// ---------- Submitting a payment ----------

describe('reporting a UPI payment', () => {
  it('puts the due in the queue and tells the teacher, in the portal and by email', async () => {
    const teacher = await UserModel.findOne({ role: 'admin' });
    await UserModel.updateOne({ _id: teacher?._id }, { $set: { email: 'teacher@example.com' } });
    const asha = await createStudent({ name: 'Asha Verma' });
    const due = await dueFor(asha);

    // Typed with spaces and small letters: it is kept in one tidy form.
    const res = await submit(asha, due.id, ' 4123 4567 8901 ').attach(
      'screenshot',
      await picture(),
      'paid.png',
    );
    expect(res.status).toBe(201);
    const after = (res.body as Envelope<FeeDueView>).data as FeeDueView;
    expect(after.status).toBe('submitted');
    expect(after.payment).toMatchObject({
      amount: 150000,
      mode: 'upi',
      transactionId: '412345678901',
      paidOn: today,
      status: 'submitted',
      receiptNo: null,
      receiptUrl: null,
    });

    // The screenshot: for the student who sent it and the admin, nobody else.
    const bela = await createStudent({ name: 'Bela' });
    const shot = after.payment?.screenshot?.url ?? '';
    expect(shot).toBe(`/files/payments/${after.payment?.id}/screenshot`);
    expect((await request(app).get(`/api/v1${shot}`).set(bearer(asha.token))).status).toBe(200);
    expect((await request(app).get(`/api/v1${shot}`).set(bearer(admin))).status).toBe(200);
    expect((await request(app).get(`/api/v1${shot}`).set(bearer(bela.token))).status).toBe(404);

    // The teacher's side.
    const [note] = await inboxOf(admin);
    expect(note).toMatchObject({ event: 'payment.submitted', link: '/admin/fees?tab=verify' });
    expect(note?.body).toContain('Asha Verma');
    expect(note?.body).toContain('412345678901');
    const [mail] = await emailsTo('teacher@example.com');
    expect(mail?.subject).toBe('Payment to check: Asha Verma');
    const count = await request(app).get('/api/v1/admin/payments/count').set(bearer(admin));
    expect((count.body as Envelope<{ submitted: number }>).data).toEqual({ submitted: 1 });

    const queue = await request(app)
      .get('/api/v1/admin/payments?status=submitted')
      .set(bearer(admin));
    const [waiting] = (queue.body as Envelope<AdminPayment[]>).data ?? [];
    expect(waiting).toMatchObject({
      transactionId: '412345678901',
      student: { id: asha.id, name: 'Asha Verma' },
      due: { amount: 150000, dueDate: DUE_DATE, status: 'submitted' },
    });

    // A second payment for the same due is refused while the first is being checked.
    const twice = await submit(asha, due.id, '999988887777');
    expect(twice.status).toBe(409);
    expect((twice.body as Envelope).error?.code).toBe('DUE_NOT_PAYABLE');
    expect(await PaymentModel.countDocuments({})).toBe(1);
  });

  it('refuses a transaction ID that was already used, by anyone', async () => {
    const asha = await createStudent({ name: 'Asha' });
    const bela = await createStudent({ name: 'Bela' });
    const ashaDue = await dueFor(asha);
    const belaDue = await dueFor(bela);
    const second = await dueFor(
      asha,
      monthly(
        { type: 'student', studentId: asha.id },
        { feeType: 'other', period: '', label: 'Exam fee', amountMode: 'fixed', amount: 50000 },
      ),
    );
    const examDue = (await myDues(asha)).find((due) => due.label === 'Exam fee') ?? second;
    await submitted(asha, ashaDue.id, '412345678901');

    // Another student, and the same student for another fee, typed a little differently.
    for (const attempt of [
      submit(bela, belaDue.id, '412345678901'),
      submit(asha, examDue.id, '4123 4567 8901'),
    ]) {
      const res = await attempt;
      expect(res.status).toBe(409);
      expect((res.body as Envelope).error?.code).toBe('TRANSACTION_ID_USED');
      expect((res.body as Envelope).error?.fields?.transactionId).toBeDefined();
    }
    // Nothing was saved, and both dues are still to pay.
    expect(await PaymentModel.countDocuments({})).toBe(1);
    expect((await FeeDueModel.findById(belaDue.id).lean())?.status).toBe('pending');
    expect((await FeeDueModel.findById(examDue.id).lean())?.status).toBe('pending');

    // Two requests with one new ID at the same moment: exactly one gets through.
    const results = await Promise.all([
      submit(bela, belaDue.id, '777766665555'),
      submit(asha, examDue.id, '777766665555'),
    ]);
    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    expect(await PaymentModel.countDocuments({ transactionId: '777766665555' })).toBe(1);
  });

  it('checks the transaction ID and the date', async () => {
    const asha = await createStudent();
    const due = await dueFor(asha);
    const short = await submit(asha, due.id, '12345');
    expect(short.status).toBe(400);
    expect((short.body as Envelope).error?.fields?.transactionId).toBeDefined();

    const future = await submit(asha, due.id, '412345678901', addDays(today, 1));
    expect(future.status).toBe(400);
    expect((future.body as Envelope).error?.fields?.paidOn).toBeDefined();

    const notAnImage = await submit(asha, due.id, '412345678901').attach(
      'screenshot',
      Buffer.from('not a picture'),
      'paid.png',
    );
    expect(notAnImage.status).toBe(400);
    expect((notAnImage.body as Envelope).error?.code).toBe('INVALID_IMAGE');
    expect(await PaymentModel.countDocuments({})).toBe(0);
    expect((await FeeDueModel.findById(due.id).lean())?.status).toBe('pending');
  });
});

// ---------- Verifying and rejecting ----------

describe('verifying a payment', () => {
  it('marks the due paid and gives the payment one receipt number', async () => {
    const asha = await createStudent({ name: 'Asha', parentEmail: 'mum@example.com' });
    const due = await dueFor(asha);
    const paymentId = await submitted(asha, due.id, '412345678901');

    const res = await verify(paymentId);
    expect(res.status).toBe(200);
    const payment = (res.body as Envelope<AdminPayment>).data as AdminPayment;
    expect(payment).toMatchObject({
      status: 'verified',
      receiptNo: `SSR-${year}-0001`,
      receiptUrl: `/files/payments/${paymentId}/receipt.pdf`,
      due: { status: 'paid' },
    });
    expect(payment.verifiedAt).not.toBeNull();
    expect(payment.verifiedByName).toMatch(/Test User/);

    const [closed] = await myDues(asha, '?status=closed');
    expect(closed).toMatchObject({ id: due.id, status: 'paid' });
    expect(closed?.paidAt).not.toBeNull();
    expect(await myDues(asha)).toEqual([]);

    // The student is told, with the receipt number, in the portal and by email.
    const [note] = await inboxOf(asha.token);
    expect(note).toMatchObject({ event: 'payment.verified', link: `/student/fees/${due.id}` });
    expect(note?.body).toContain(`SSR-${year}-0001`);
    const mails = await emailsTo('mum@example.com');
    expect(mails.map((mail) => mail.subject)).toContain(
      `Payment received: ${due.label} | The Study Shack`,
    );
    expect(await AuditLogModel.countDocuments({ action: 'payment.verified' })).toBe(1);

    // Verifying or rejecting it again is refused, and no second number is used.
    expect((await verify(paymentId)).status).toBe(409);
    const rejected = await reject(paymentId);
    expect((rejected.body as Envelope).error?.code).toBe('PAYMENT_NOT_WAITING');
    expect((await CounterModel.findById(`receipt-${year}`).lean())?.seq).toBe(1);
    expect((await verify('0123456789abcdef01234567')).status).toBe(404);
  });

  it('gives exactly one receipt number when two verify requests race', async () => {
    const asha = await createStudent({ name: 'Asha' });
    const bela = await createStudent({ name: 'Bela' });
    const first = await submitted(asha, (await dueFor(asha)).id, '111122223333');
    const second = await submitted(bela, (await dueFor(bela)).id, '444455556666');

    // The same payment, verified twice at the same moment.
    const race = await Promise.all([verify(first), verify(first)]);
    expect(race.map((res) => res.status).sort()).toEqual([200, 409]);
    expect((await PaymentModel.findById(first).lean())?.receiptNo).toBe(`SSR-${year}-0001`);
    expect((await CounterModel.findById(`receipt-${year}`).lean())?.seq).toBe(1);

    // The next payment gets the next number: none was skipped by the request that lost.
    const next = await verify(second);
    expect((next.body as Envelope<AdminPayment>).data?.receiptNo).toBe(`SSR-${year}-0002`);
  });

  it('returns the due to "to pay" when a payment is rejected, and frees its transaction ID', async () => {
    const asha = await createStudent({ name: 'Asha', email: 'asha@example.com' });
    const bela = await createStudent({ name: 'Bela' });
    const due = await dueFor(asha);
    const belaDue = await dueFor(bela);
    const paymentId = await submitted(asha, due.id, '412345678901');

    const noReason = await request(app)
      .post(`/api/v1/admin/payments/${paymentId}/reject`)
      .set(bearer(admin))
      .send({ reason: '' });
    expect(noReason.status).toBe(400);

    const res = await reject(paymentId, 'The amount in the bank is ₹1,000, not ₹1,500.');
    expect(res.status).toBe(200);
    expect((res.body as Envelope<AdminPayment>).data).toMatchObject({
      status: 'rejected',
      rejectReason: 'The amount in the bank is ₹1,000, not ₹1,500.',
      receiptNo: null,
      due: { status: 'pending' },
    });

    // The student sees the due open again, with what became of their payment.
    const [open] = await myDues(asha);
    expect(open).toMatchObject({ id: due.id, status: 'pending' });
    expect(open?.payment).toMatchObject({ status: 'rejected', transactionId: '412345678901' });
    const [note] = await inboxOf(asha.token);
    expect(note?.event).toBe('payment.rejected');
    expect(note?.body).toContain('₹1,000, not ₹1,500');
    expect((await emailsTo('asha@example.com')).map((mail) => mail.subject)).toContain(
      `Payment not confirmed: ${due.label} | The Study Shack`,
    );
    expect(await CounterModel.findById(`receipt-${year}`).lean()).toBeNull();

    // The transaction ID is free again: here it turns out to be Bela's payment.
    expect((await submit(bela, belaDue.id, '412345678901')).status).toBe(201);
    // And Asha can send another one for her own due.
    expect((await submit(asha, due.id, '999988887777')).status).toBe(201);
    expect(await PaymentModel.countDocuments({ feeDueId: due.id })).toBe(2);
  });
});

// ---------- Cash ----------

describe('a cash payment', () => {
  it('pays a waiting due at once, with a receipt', async () => {
    const asha = await createStudent({ name: 'Asha' });
    const due = await dueFor(asha);
    const res = await request(app)
      .post(`/api/v1/admin/fee-dues/${due.id}/cash`)
      .set(bearer(admin))
      .send({ paidOn: today, note: 'Paid at the desk.' });
    expect(res.status).toBe(201);
    const paid = (res.body as Envelope<AdminFeeDue>).data as AdminFeeDue;
    expect(paid.status).toBe('paid');
    expect(paid.payment).toMatchObject({
      mode: 'cash',
      status: 'verified',
      amount: 150000,
      transactionId: null,
      note: 'Paid at the desk.',
      receiptNo: `SSR-${year}-0001`,
    });
    const [note] = await inboxOf(asha.token);
    expect(note?.event).toBe('payment.cash');
    expect(await AuditLogModel.countDocuments({ action: 'payment.cash_recorded' })).toBe(1);

    // Paid is paid: no second cash payment, and no UPI payment either.
    const again = await request(app)
      .post(`/api/v1/admin/fee-dues/${due.id}/cash`)
      .set(bearer(admin))
      .send({ paidOn: today });
    expect(again.status).toBe(409);
    expect((await submit(asha, due.id, '412345678901')).status).toBe(409);
  });

  it('can create the fee and its payment together', async () => {
    const asha = await createStudent({ name: 'Asha' });
    const cash = (body: Record<string, unknown>) =>
      request(app)
        .post(`/api/v1/admin/students/${asha.id}/cash-payments`)
        .set(bearer(admin))
        .send(body);

    const res = await cash({
      feeType: 'monthly',
      period: PERIOD,
      amount: 150000,
      paidOn: today,
      note: '',
    });
    expect(res.status).toBe(201);
    expect((res.body as Envelope<AdminFeeDue>).data).toMatchObject({
      status: 'paid',
      label: `Monthly fee for January ${Number(year) + 1}`,
      amount: 150000,
      student: { id: asha.id },
      payment: { mode: 'cash', receiptNo: `SSR-${year}-0001` },
    });

    // That month is now taken, for cash and for reminders alike.
    const twice = await cash({ feeType: 'monthly', period: PERIOD, amount: 150000, paidOn: today });
    expect(twice.status).toBe(409);
    expect((twice.body as Envelope).error?.fields?.period).toBeDefined();
    expect((await remind(monthly({ type: 'student', studentId: asha.id }))).created).toBe(0);
    // The failed attempt took no receipt number with it.
    const other = await cash({ feeType: 'other', label: 'Books', amount: 80000, paidOn: today });
    expect((other.body as Envelope<AdminFeeDue>).data?.payment?.receiptNo).toBe(`SSR-${year}-0002`);

    const noLabel = await cash({ feeType: 'other', amount: 80000, paidOn: today });
    expect(noLabel.status).toBe(400);
    expect((noLabel.body as Envelope).error?.fields?.label).toBeDefined();
  });
});

// ---------- The admin's list ----------

describe("the admin's fee list", () => {
  it('changes or cancels a due only while it is waiting to be paid', async () => {
    const asha = await createStudent();
    const due = await dueFor(asha);
    const patch = (body: Record<string, unknown>) =>
      request(app).patch(`/api/v1/admin/fee-dues/${due.id}`).set(bearer(admin)).send(body);

    const changed = await patch({ amount: 120000, dueDate: `${Number(year) + 1}-01-15` });
    expect((changed.body as Envelope<AdminFeeDue>).data).toMatchObject({
      amount: 120000,
      dueDate: `${Number(year) + 1}-01-15`,
    });
    expect(await AuditLogModel.countDocuments({ action: 'fee_due.updated' })).toBe(1);

    // Once a payment is in, the amount is what the payment was made for.
    const paymentId = await submitted(asha, due.id, '412345678901');
    expect((await patch({ amount: 100000, dueDate: DUE_DATE })).status).toBe(409);
    const cancel = await request(app)
      .post(`/api/v1/admin/fee-dues/${due.id}/cancel`)
      .set(bearer(admin))
      .send({});
    expect(cancel.status).toBe(409);
    expect((cancel.body as Envelope).error?.code).toBe('DUE_NOT_PENDING');
    expect((await verify(paymentId)).status).toBe(200);
    expect((await PaymentModel.findById(paymentId).lean())?.amount).toBe(120000);
  });

  it('filters, adds up the totals and shows month by month', async () => {
    const other = await createBranch({ name: 'Mohali' });
    const asha = await createStudent({ name: 'Asha Verma', fees: [150000] });
    const bela = await createStudent({ name: 'Bela Singh', fees: [200000] });
    const chitra = await createStudent({ name: 'Chitra Rao', branchId: other.id, fees: [100000] });
    const ashaDue = await dueFor(asha);
    const belaDue = await dueFor(bela);
    await dueFor(chitra);
    // Asha has paid and Bela's payment is being checked.
    await verify(await submitted(asha, ashaDue.id, '111122223333'));
    await submitted(bela, belaDue.id, '444455556666');
    // An old fee of Chitra's that is overdue.
    const lastMonth = addDays(today, -40);
    await remind(
      monthly(
        { type: 'student', studentId: chitra.id },
        { period: lastMonth.slice(0, 7), dueDate: lastMonth },
      ),
    );

    const list = async (query: string): Promise<AdminFeeDue[]> => {
      const res = await request(app).get(`/api/v1/admin/fee-dues${query}`).set(bearer(admin));
      expect(res.status).toBe(200);
      return (res.body as Envelope<AdminFeeDue[]>).data ?? [];
    };
    expect(await list('')).toHaveLength(4);
    expect((await list('?status=paid')).map((due) => due.student.name)).toEqual(['Asha Verma']);
    expect((await list('?status=submitted')).map((due) => due.student.name)).toEqual([
      'Bela Singh',
    ]);
    expect((await list(`?branchId=${other.id}`)).map((due) => due.student.name)).toEqual([
      'Chitra Rao',
      'Chitra Rao',
    ]);
    expect((await list('?overdue=true')).map((due) => due.dueDate)).toEqual([lastMonth]);
    expect(await list(`?month=${PERIOD}`)).toHaveLength(3);
    expect((await list('?q=bela')).map((due) => due.student.name)).toEqual(['Bela Singh']);
    expect(await list(`?studentId=${chitra.id}`)).toHaveLength(2);
    const ashaCourse = await EnrollmentModel.findOne({ studentId: asha.id }).lean();
    expect(
      (await list(`?courseId=${String(ashaCourse?.courseId)}`)).map((due) => due.student.name),
    ).toEqual(['Asha Verma']);

    const totalsRes = await request(app).get('/api/v1/admin/fee-dues/totals').set(bearer(admin));
    expect((totalsRes.body as Envelope<FeeDueTotals>).data).toEqual({
      pending: { count: 2, amount: 200000 },
      submitted: { count: 1, amount: 200000 },
      paid: { count: 1, amount: 150000 },
      cancelled: { count: 0, amount: 0 },
      overdue: { count: 1, amount: 100000 },
    });

    const monthsRes = await request(app)
      .get('/api/v1/admin/fee-dues/months?months=3')
      .set(bearer(admin));
    const months = (monthsRes.body as Envelope<FeeMonth[]>).data ?? [];
    expect(months.find((month) => month.month === PERIOD)).toEqual({
      month: PERIOD,
      billed: 450000,
      collected: 150000,
      outstanding: 300000,
      dues: 3,
    });
    // Every month in between is listed, also the ones with no fees.
    expect(months.map((month) => month.month)).toEqual([...months.map((m) => m.month)].sort());
    expect(months.some((month) => month.dues === 0)).toBe(true);
  });

  it('reminds the students of unpaid dues again, and leaves out the rest', async () => {
    const asha = await createStudent({ name: 'Asha', parentEmail: 'mum@example.com' });
    const bela = await createStudent({ name: 'Bela' });
    const ashaDue = await dueFor(asha);
    const belaDue = await dueFor(bela);
    await verify(await submitted(bela, belaDue.id, '444455556666'));
    await JobModel.deleteMany({});

    const res = await request(app)
      .post('/api/v1/admin/fee-dues/remind')
      .set(bearer(admin))
      .send({ dueIds: [ashaDue.id, belaDue.id], sendEmail: true });
    expect(res.status).toBe(200);
    expect((res.body as Envelope<FeeDueRemindResult>).data).toEqual({ reminded: 1, skipped: 1 });

    const notes = await inboxOf(asha.token);
    expect(notes).toHaveLength(2);
    expect(notes[0]).toMatchObject({
      kind: 'fee_reminder',
      title: `Reminder: ${ashaDue.label}`,
      link: `/student/fees/${ashaDue.id}`,
    });
    const [mail] = await emailsTo('mum@example.com');
    expect(mail?.subject).toBe(`Reminder: ${ashaDue.label} | The Study Shack`);
    // Bela, who has paid, hears nothing more than "payment verified".
    expect((await inboxOf(bela.token)).map((note) => note.kind)).toEqual([
      'system',
      'fee_reminder',
    ]);
    const due = await request(app).get(`/api/v1/admin/fee-dues/${ashaDue.id}`).set(bearer(admin));
    expect((due.body as Envelope<AdminFeeDue>).data?.lastRemindedAt).not.toBeNull();
  });
});

// ---------- Documents ----------

describe('receipts and statements', () => {
  const pdfOf = (res: request.Response): Buffer => res.body as Buffer;
  const getPdf = (path: string, token: string) =>
    request(app)
      .get(`/api/v1${path}`)
      .set(bearer(token))
      .buffer(true)
      .parse((response, done) => {
        const chunks: Buffer[] = [];
        response.on('data', (chunk: Buffer) => chunks.push(chunk));
        response.on('end', () => done(null, Buffer.concat(chunks)));
      });

  it('gives the receipt to the student who paid and to the admin, and to nobody else', async () => {
    const asha = await createStudent({ name: 'Asha' });
    const bela = await createStudent({ name: 'Bela' });
    const due = await dueFor(asha);
    const paymentId = await submitted(asha, due.id, '412345678901');
    const path = `/files/payments/${paymentId}/receipt.pdf`;

    // There is no receipt until the payment is verified.
    expect((await request(app).get(`/api/v1${path}`).set(bearer(asha.token))).status).toBe(404);
    await verify(paymentId);

    const own = await getPdf(path, asha.token);
    expect(own.status).toBe(200);
    expect(own.headers['content-type']).toBe('application/pdf');
    expect(own.headers['content-disposition']).toBe(
      `attachment; filename="receipt-SSR-${year}-0001.pdf"`,
    );
    expect(own.headers['cache-control']).toBe('private, no-store');
    expect(pdfOf(own).subarray(0, 5).toString()).toBe('%PDF-');
    // The document's title, which PDF readers show, carries the receipt number.
    expect(pdfOf(own).includes(`Receipt SSR-${year}-0001`)).toBe(true);

    expect((await getPdf(path, admin)).status).toBe(200);
    const other = await request(app).get(`/api/v1${path}`).set(bearer(bela.token));
    expect(other.status).toBe(404);
    expect((await request(app).get(`/api/v1${path}`)).status).toBe(401);

    // The payment history lists it, with the link to the receipt.
    const history = await request(app).get('/api/v1/me/payments').set(bearer(asha.token));
    const [entry] = (history.body as Envelope<PaymentView[]>).data ?? [];
    expect(entry).toMatchObject({ id: paymentId, status: 'verified', receiptUrl: path });
    expect(
      (
        (await request(app).get('/api/v1/me/payments').set(bearer(bela.token))).body as Envelope<
          PaymentView[]
        >
      ).data,
    ).toEqual([]);
  });

  it('makes a statement for the student, and for the admin by student id', async () => {
    const asha = await createStudent({ name: 'Asha' });
    const due = await dueFor(asha);
    await verify(await submitted(asha, due.id, '412345678901'));

    const own = await getPdf(
      `/me/statement.pdf?from=${year}-04-01&to=${Number(year) + 1}-03-31`,
      asha.token,
    );
    expect(own.status).toBe(200);
    expect(own.headers['content-type']).toBe('application/pdf');
    expect(pdfOf(own).subarray(0, 5).toString()).toBe('%PDF-');
    // With no dates it covers the financial year that today is in.
    expect((await getPdf('/me/statement.pdf', asha.token)).status).toBe(200);

    const asAdmin = await getPdf(`/admin/students/${asha.id}/statement.pdf`, admin);
    expect(asAdmin.status).toBe(200);
    expect(asAdmin.headers['content-disposition']).toContain('fee-statement-SS-');

    // A student has no way to name another student: the admin's route is closed to them.
    const sneaky = await request(app)
      .get(`/api/v1/admin/students/${asha.id}/statement.pdf`)
      .set(bearer(asha.token));
    expect(sneaky.status).toBe(403);
    const backwards = await request(app)
      .get('/api/v1/me/statement.pdf?from=2026-12-31&to=2026-01-01')
      .set(bearer(asha.token));
    expect(backwards.status).toBe(400);
  });
});
