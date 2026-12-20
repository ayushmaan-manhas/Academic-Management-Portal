import type { Express } from 'express';
import { Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  attendanceStreak,
  type AdminDashboard,
  type AppointmentStatus,
  type AttendanceOverview,
  type AttendanceStatus,
  type AttendanceSummary,
  type AuditLogEntry,
  type FeeDueStatus,
  type FeeMonth,
  type InboxItem,
  type MyFeeSummary,
  type StudentDashboard,
} from '@study-shack/shared';
import { createApp } from '../../app.js';
import { addDays, DAY_MS, istDateOf, istMoment } from '../../lib/dates.js';
import { bearer, createBranch, createUser, signIn, type Envelope } from '../../test/factories.js';
import { startTestDatabase, stopTestDatabase } from '../../test/mongo.js';
import { AppointmentModel } from '../appointments/appointment.model.js';
import { AttendanceModel } from '../attendance/attendance.model.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { BranchModel } from '../branches/branch.model.js';
import { ContactMessageModel } from '../contact/contact-message.model.js';
import { CourseModel, type CourseDocument } from '../courses/course.model.js';
import { MaterialModel } from '../courses/material.model.js';
import { FeeDueModel } from '../fees/fee-due.model.js';
import { PaymentModel } from '../fees/payment.model.js';
import { InboxModel, NotificationModel } from '../notifications/notification.model.js';
import { EnrollmentModel } from '../students/enrollment.model.js';
import { StudentModel } from '../students/student.model.js';
import { UserModel, type UserDocument } from '../users/user.model.js';

// The dashboards promise one thing above all: each number is the number of the list
// it links to. So these tests fill the database, read a dashboard, and compare every
// figure with the answer of the list's own endpoint.

let app: Express;
let admin: string;
let adminUser: UserDocument;
let sector17: string;
let mohali: string;
let maths: CourseDocument;

const now = new Date();
const today = istDateOf(now);
const thisMonth = today.slice(0, 7);
const monthStart = `${thisMonth}-01`;

beforeAll(async () => {
  await startTestDatabase();
  await Promise.all([UserModel.init(), StudentModel.init(), AttendanceModel.init()]);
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
    MaterialModel.deleteMany({}),
    BranchModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
    AttendanceModel.deleteMany({}),
    FeeDueModel.deleteMany({}),
    PaymentModel.deleteMany({}),
    AppointmentModel.deleteMany({}),
    ContactMessageModel.deleteMany({}),
    NotificationModel.deleteMany({}),
    InboxModel.deleteMany({}),
  ]);
  sector17 = (await createBranch({ name: 'Sector 17' })).id;
  mohali = (await createBranch({ name: 'Mohali', city: 'Mohali' })).id;
  adminUser = await createUser({ role: 'admin', name: 'Asha Rao' });
  admin = (await signIn(app, adminUser.username)).accessToken;
  maths = await createCourse('Mathematics');
});

// ---------- Helpers ----------

async function createCourse(subject: string): Promise<CourseDocument> {
  const name = `CBSE-8-${subject}`;
  return CourseModel.create({
    board: 'CBSE',
    classLevel: '8',
    subject,
    name,
    nameKey: name.toLowerCase(),
    branchIds: [sector17, mohali],
  });
}

interface TestStudent {
  id: string;
  user: UserDocument;
  branchId: string;
  token: () => Promise<string>;
}

let admissions = 0;

async function createStudent(
  name: string,
  options: {
    branchId?: string;
    status?: 'active' | 'pending' | 'disabled';
    enrolled?: boolean;
  } = {},
): Promise<TestStudent> {
  admissions += 1;
  const user = await createUser({ name, status: options.status ?? 'active' });
  const branchId = options.branchId ?? sector17;
  const student = await StudentModel.create({
    userId: user._id,
    branchId,
    admissionNo: `SS-2026-${String(admissions).padStart(4, '0')}`,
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
    parent: { name: 'Anita Sharma', relation: 'mother', phone: '9876543210', email: null },
  });
  if (options.enrolled !== false) {
    await EnrollmentModel.create({
      studentId: student._id,
      courseId: maths._id,
      branchId,
      monthlyFee: 150000,
      startDate: '2020-01-01',
      isActive: true,
    });
  }
  return {
    id: student.id,
    user,
    branchId,
    token: async () => (await signIn(app, user.username)).accessToken,
  };
}

let dues = 0;

async function createDue(
  student: TestStudent,
  options: { status?: FeeDueStatus; dueDate?: string; amount?: number; month?: string } = {},
) {
  dues += 1;
  const dueDate = options.dueDate ?? addDays(today, 5);
  const status = options.status ?? 'pending';
  return FeeDueModel.create({
    studentId: student.id,
    userId: student.user._id,
    branchId: student.branchId,
    feeType: 'other',
    period: null,
    month: options.month ?? dueDate.slice(0, 7),
    label: `Fee ${dues}`,
    amount: options.amount ?? 150000,
    dueDate,
    status,
    countsForMonth: false,
    paidAt: status === 'paid' ? now : null,
  });
}

async function createPayment(student: TestStudent, status: 'submitted' | 'verified' | 'rejected') {
  const due = await createDue(student, { status: status === 'verified' ? 'paid' : 'submitted' });
  return PaymentModel.create({
    feeDueId: due._id,
    studentId: student.id,
    userId: student.user._id,
    branchId: student.branchId,
    label: due.label,
    amount: due.amount,
    mode: 'upi',
    transactionId: `TXN${String(due._id).slice(-10).toUpperCase()}`,
    holdsTxnId: status !== 'rejected',
    paidOn: today,
    status,
  });
}

let slots = 0;

// A visit at a time of its own, so the "one booking per slot" index never objects.
async function createAppointment(startAt: Date, status: AppointmentStatus, student?: TestStudent) {
  slots += 1;
  const start = new Date(startAt.getTime() + slots * 60_000);
  return AppointmentModel.create({
    branchId: sector17,
    hostUserId: adminUser._id,
    startAt: start,
    endAt: new Date(start.getTime() + 30 * 60_000),
    visitor: {
      name: 'Anita Sharma',
      relation: 'parent',
      phone: '9876543210',
      email: 'a@example.com',
    },
    purpose: 'progress',
    status,
    isActive: status === 'pending' || status === 'confirmed',
    studentUserId: student ? student.user._id : null,
  });
}

async function mark(student: TestStudent, date: string, status: AttendanceStatus): Promise<void> {
  await AttendanceModel.create({
    branchId: student.branchId,
    courseId: maths._id,
    studentId: student.id,
    date,
    status,
    markedBy: adminUser._id,
  });
}

async function notify(student: TestStudent, title: string, read = false): Promise<void> {
  const notification = await NotificationModel.create({
    kind: 'announcement',
    title,
    body: 'Please read this.',
    audience: { type: 'students', label: 'One student', ids: [new Types.ObjectId(student.id)] },
    recipientCount: 1,
    createdBy: adminUser._id,
  });
  await InboxModel.create({
    notificationId: notification._id,
    userId: student.user._id,
    readAt: read ? now : null,
    emailStatus: 'none',
  });
}

async function get<T>(path: string, token: string): Promise<{ data: T; total: number }> {
  const res = await request(app).get(`/api/v1${path}`).set(bearer(token));
  expect(res.status, `${path}: ${JSON.stringify(res.body)}`).toBe(200);
  const body = res.body as Envelope<T>;
  if (body.data === undefined) throw new Error(`${path} answered without data`);
  return { data: body.data, total: body.meta?.total ?? -1 };
}

// How many rows a list holds in all, whichever page was asked for.
const totalOf = async (path: string, token = admin): Promise<number> =>
  (await get<unknown[]>(path, token)).total;

// ---------- The streak ----------

describe('the streak of days in class', () => {
  it('counts back from the newest day until an absence', () => {
    expect(attendanceStreak([])).toBe(0);
    expect(attendanceStreak(['present', 'late', 'present', 'absent', 'present'])).toBe(3);
    expect(attendanceStreak(['absent', 'present'])).toBe(0);
  });

  it('skips an excused day without ending the run', () => {
    expect(attendanceStreak(['present', 'excused', 'present', 'absent'])).toBe(2);
    expect(attendanceStreak(['excused', 'excused'])).toBe(0);
  });
});

// ---------- The admin's dashboard ----------

describe('GET /admin/dashboard', () => {
  it('is for the admin only', async () => {
    const student = await createStudent('Meera Sharma');
    const asStudent = await request(app)
      .get('/api/v1/admin/dashboard')
      .set(bearer(await student.token()));
    expect(asStudent.status).toBe(403);
    expect((await request(app).get('/api/v1/admin/dashboard')).status).toBe(401);
  });

  it('answers with zeros and every branch when the academy is new', async () => {
    const { data } = await get<AdminDashboard>('/admin/dashboard', admin);
    expect(data.today).toBe(today);
    expect(data.queues).toEqual({
      registrations: 0,
      payments: 0,
      messages: 0,
      overdue: { count: 0, amount: 0 },
      appointmentsToday: { total: 0, active: 0, toConfirm: 0, cancelled: 0 },
    });
    expect(data.fees).toHaveLength(12);
    expect(data.fees.at(-1)).toEqual({
      month: thisMonth,
      billed: 0,
      collected: 0,
      outstanding: 0,
      dues: 0,
    });
    expect(data.attendance.overall.percent).toBeNull();
    expect(data.attendance.branches.map((branch) => branch.branchName)).toEqual([
      'Mohali',
      'Sector 17',
    ]);
    expect(data.students).toEqual({
      total: 0,
      branches: [
        { branchId: mohali, branchName: 'Mohali', city: 'Mohali', students: 0 },
        { branchId: sector17, branchName: 'Sector 17', city: 'Chandigarh', students: 0 },
      ],
    });
  });

  it('shows the same queue counts as the lists behind the cards', async () => {
    const meera = await createStudent('Meera Sharma');
    const kabir = await createStudent('Kabir Singh');
    // Registrations waiting, and one that is not.
    await createStudent('Waiting One', { status: 'pending', enrolled: false });
    await createStudent('Waiting Two', { status: 'pending', enrolled: false });
    // Payments: two to verify, one already verified, one rejected.
    await createPayment(meera, 'submitted');
    await createPayment(kabir, 'submitted');
    await createPayment(meera, 'verified');
    await createPayment(kabir, 'rejected');
    // Fees: two overdue, one due later, one overdue but cancelled, one overdue but paid.
    await createDue(meera, { dueDate: addDays(today, -3), amount: 150000 });
    await createDue(kabir, { dueDate: addDays(today, -40), amount: 200000 });
    await createDue(kabir, { dueDate: addDays(today, 4) });
    await createDue(meera, { dueDate: addDays(today, -3), status: 'cancelled' });
    await createDue(meera, { dueDate: addDays(today, -3), status: 'paid' });
    // Messages: two new, one answered.
    for (const status of ['new', 'new', 'replied'] as const) {
      await ContactMessageModel.create({
        name: 'Ravi',
        phone: '9876543210',
        email: 'ravi@example.com',
        subject: 'Timings',
        message: 'When are the classes?',
        status,
      });
    }
    // Visits: four today in different states, one yesterday, one tomorrow.
    const noon = istMoment(today, '12:00');
    await createAppointment(noon, 'pending');
    await createAppointment(noon, 'confirmed');
    await createAppointment(noon, 'completed');
    await createAppointment(noon, 'cancelled');
    await createAppointment(new Date(noon.getTime() - DAY_MS), 'confirmed');
    await createAppointment(new Date(noon.getTime() + DAY_MS), 'pending');

    const { queues } = (await get<AdminDashboard>('/admin/dashboard', admin)).data;

    expect(queues.registrations).toBe(2);
    expect(queues.registrations).toBe(await totalOf('/admin/registrations?status=pending'));

    expect(queues.payments).toBe(2);
    expect(queues.payments).toBe(await totalOf('/admin/payments?status=submitted'));

    expect(queues.messages).toBe(2);
    expect(queues.messages).toBe(await totalOf('/admin/contact-messages?status=new'));

    expect(queues.overdue).toEqual({ count: 2, amount: 350000 });
    expect(queues.overdue.count).toBe(await totalOf('/admin/fee-dues?overdue=true'));

    expect(queues.appointmentsToday).toEqual({ total: 4, active: 2, toConfirm: 1, cancelled: 1 });
    expect(queues.appointmentsToday.total).toBe(
      await totalOf(`/admin/appointments?from=${today}&to=${today}`),
    );
    expect(queues.appointmentsToday.toConfirm).toBe(
      await totalOf(`/admin/appointments?from=${today}&to=${today}&status=pending`),
    );
  });

  it('shows the fee months of the Fees screen', async () => {
    const meera = await createStudent('Meera Sharma');
    await createDue(meera, { status: 'paid', amount: 150000, dueDate: `${thisMonth}-10` });
    await createDue(meera, { status: 'pending', amount: 50000, dueDate: `${thisMonth}-10` });
    await createDue(meera, { status: 'cancelled', amount: 90000, dueDate: `${thisMonth}-10` });

    const { fees } = (await get<AdminDashboard>('/admin/dashboard', admin)).data;
    const months = (await get<FeeMonth[]>('/admin/fee-dues/months?months=12', admin)).data;

    expect(fees).toEqual(months);
    expect(fees.find((month) => month.month === thisMonth)).toEqual({
      month: thisMonth,
      billed: 200000,
      collected: 150000,
      outstanding: 50000,
      dues: 2,
    });
  });

  it('shows this month’s attendance of each branch, as the reports do', async () => {
    const meera = await createStudent('Meera Sharma');
    const kabir = await createStudent('Kabir Singh');
    const noor = await createStudent('Noor Gill', { branchId: mohali });
    await mark(meera, today, 'present');
    await mark(kabir, today, 'absent');
    await mark(noor, today, 'late');
    // Last month does not count.
    await mark(meera, addDays(monthStart, -1), 'absent');

    const { attendance } = (await get<AdminDashboard>('/admin/dashboard', admin)).data;

    expect(attendance.from).toBe(monthStart);
    expect(attendance.to).toBe(today);
    expect(attendance.overall.percent).toBe(66.7);
    const byName = new Map(attendance.branches.map((branch) => [branch.branchName, branch]));
    expect(byName.get('Sector 17')?.percent).toBe(50);
    expect(byName.get('Mohali')?.percent).toBe(100);

    for (const branch of attendance.branches) {
      const summary = (
        await get<AttendanceSummary>(
          `/admin/attendance/summary?branchId=${branch.branchId}&from=${monthStart}&to=${today}`,
          admin,
        )
      ).data;
      expect(branch.counts).toEqual(summary.counts);
      expect(branch.percent).toBe(summary.percent);
    }
    const all = (
      await get<AttendanceSummary>(
        `/admin/attendance/summary?from=${monthStart}&to=${today}`,
        admin,
      )
    ).data;
    expect(attendance.overall.counts).toEqual(all.counts);
  });

  it('counts the active students of each branch, as the Students list does', async () => {
    await createStudent('Meera Sharma');
    await createStudent('Kabir Singh');
    await createStudent('Noor Gill', { branchId: mohali });
    await createStudent('Left Long Ago', { status: 'disabled' });
    await createStudent('Still Waiting', { status: 'pending', enrolled: false });

    const { students } = (await get<AdminDashboard>('/admin/dashboard', admin)).data;

    expect(students.total).toBe(3);
    expect(students.total).toBe(await totalOf('/admin/students?status=active'));
    for (const branch of students.branches) {
      expect(branch.students).toBe(
        await totalOf(`/admin/students?status=active&branchId=${branch.branchId}`),
      );
    }
    expect(students.branches.map((branch) => branch.students)).toEqual([1, 2]);
  });

  it('lists the newest activity from the audit log', async () => {
    for (let index = 0; index < 10; index += 1) {
      await AuditLogModel.create({
        actorId: adminUser._id,
        action: 'branch.updated',
        entity: 'branch',
        entityId: sector17,
        summary: `Change ${index}`,
        at: new Date(now.getTime() - (10 - index) * 60_000),
      });
    }

    const { activity } = (await get<AdminDashboard>('/admin/dashboard', admin)).data;
    const log = (await get<AuditLogEntry[]>('/admin/audit-logs?limit=8', admin)).data;

    expect(activity).toHaveLength(8);
    expect(activity.map((entry) => entry.id)).toEqual(log.map((entry) => entry.id));
    expect(activity[0]?.summary).toBe('Change 9');
    expect(activity[0]?.actorName).toBe('Asha Rao');
  });
});

// ---------- The student's dashboard ----------

describe('GET /me/dashboard', () => {
  it('is for students only', async () => {
    expect((await request(app).get('/api/v1/me/dashboard').set(bearer(admin))).status).toBe(403);
    expect((await request(app).get('/api/v1/me/dashboard')).status).toBe(401);
  });

  it('is calm and empty for a student who has just joined', async () => {
    const meera = await createStudent('Meera Sharma', { enrolled: false });
    const { data } = await get<StudentDashboard>('/me/dashboard', await meera.token());

    expect(data.branch).toEqual({ id: sector17, name: 'Sector 17', city: 'Chandigarh' });
    expect(data.fees.next).toBeNull();
    expect(data.fees.summary.toPay).toEqual({ count: 0, amount: 0 });
    expect(data.attendance.last30.percent).toBeNull();
    expect(data.attendance.months).toHaveLength(6);
    expect(data.attendance.streak).toBe(0);
    expect(data.unread).toBe(0);
    expect(data.notifications).toEqual([]);
    expect(data.materials).toEqual([]);
    expect(data.nextAppointment).toBeNull();
  });

  it('shows the fee to pay first and the same sums as the Fees page', async () => {
    const meera = await createStudent('Meera Sharma');
    await createDue(meera, { dueDate: addDays(today, 9), amount: 150000 });
    const soonest = await createDue(meera, { dueDate: addDays(today, -2), amount: 60000 });
    await createDue(meera, { dueDate: addDays(today, -9), status: 'submitted' });
    await createDue(meera, { dueDate: addDays(today, -20), status: 'paid' });
    const token = await meera.token();

    const { fees } = (await get<StudentDashboard>('/me/dashboard', token)).data;
    const summary = (await get<MyFeeSummary>('/me/fee-summary', token)).data;

    expect(fees.summary).toEqual(summary);
    expect(fees.summary.toPay).toEqual({ count: 2, amount: 210000 });
    // The fee being checked is older, but it is not one to pay.
    expect(fees.next).toEqual({
      id: soonest.id,
      label: soonest.label,
      amount: 60000,
      dueDate: addDays(today, -2),
      overdue: true,
    });
  });

  it('shows the attendance of the Attendance page, and the streak', async () => {
    const meera = await createStudent('Meera Sharma');
    await mark(meera, addDays(today, -4), 'absent');
    await mark(meera, addDays(today, -3), 'present');
    await mark(meera, addDays(today, -2), 'excused');
    await mark(meera, addDays(today, -1), 'late');
    await mark(meera, today, 'present');
    const token = await meera.token();

    const { attendance } = (await get<StudentDashboard>('/me/dashboard', token)).data;
    const page = (await get<AttendanceOverview>('/me/attendance', token)).data;

    expect(attendance.last30).toEqual(page.last30);
    expect(attendance.months).toEqual(page.months);
    expect(attendance.last30.percent).toBe(75);
    expect(attendance.streak).toBe(3);
  });

  it('shows the newest five notifications and the unread count of the bell', async () => {
    const meera = await createStudent('Meera Sharma');
    const kabir = await createStudent('Kabir Singh');
    for (let index = 1; index <= 7; index += 1) {
      await notify(meera, `Notice ${index}`, index <= 3);
    }
    await notify(kabir, 'For Kabir only');
    const token = await meera.token();

    const data = (await get<StudentDashboard>('/me/dashboard', token)).data;
    const inbox = (await get<InboxItem[]>('/me/notifications?limit=5', token)).data;
    const bell = (await get<{ unread: number }>('/me/notifications/unread-count', token)).data;

    expect(data.unread).toBe(4);
    expect(data.unread).toBe(bell.unread);
    expect(data.notifications.map((item) => item.id)).toEqual(inbox.map((item) => item.id));
    expect(data.notifications).toHaveLength(5);
    expect(data.notifications.map((item) => item.title)).not.toContain('For Kabir only');
  });

  it('shows the newest study material of the student’s own courses only', async () => {
    const meera = await createStudent('Meera Sharma');
    const science = await createCourse('Science');
    for (let index = 1; index <= 6; index += 1) {
      await MaterialModel.create({
        courseId: maths._id,
        title: `Worksheet ${index}`,
        links: index === 6 ? [{ label: 'Video', url: 'https://example.com/v' }] : [],
        createdBy: adminUser._id,
        createdAt: new Date(now.getTime() - (10 - index) * 60_000),
      });
    }
    await MaterialModel.create({
      courseId: science._id,
      title: 'Not my course',
      createdBy: adminUser._id,
    });

    const { materials } = (await get<StudentDashboard>('/me/dashboard', await meera.token())).data;

    expect(materials.map((material) => material.title)).toEqual([
      'Worksheet 6',
      'Worksheet 5',
      'Worksheet 4',
      'Worksheet 3',
      'Worksheet 2',
    ]);
    expect(materials[0]).toMatchObject({
      courseId: maths.id,
      courseName: 'CBSE-8-Mathematics',
      links: 1,
      photos: 0,
    });
  });

  it('shows the soonest visit that is still on', async () => {
    const meera = await createStudent('Meera Sharma');
    const kabir = await createStudent('Kabir Singh');
    const inDays = (days: number): Date => new Date(now.getTime() + days * DAY_MS);
    await createAppointment(inDays(-2), 'completed', meera);
    await createAppointment(inDays(1), 'cancelled', meera);
    const next = await createAppointment(inDays(3), 'confirmed', meera);
    await createAppointment(inDays(6), 'pending', meera);
    await createAppointment(inDays(2), 'confirmed', kabir);

    const data = (await get<StudentDashboard>('/me/dashboard', await meera.token())).data;

    expect(data.nextAppointment?.id).toBe(next.id);
    expect(data.nextAppointment?.status).toBe('confirmed');
  });

  it('never shows another student’s figures', async () => {
    const meera = await createStudent('Meera Sharma');
    const kabir = await createStudent('Kabir Singh');
    await createDue(kabir, { dueDate: addDays(today, -2) });
    await mark(kabir, today, 'absent');
    await notify(kabir, 'For Kabir only');

    const data = (await get<StudentDashboard>('/me/dashboard', await meera.token())).data;

    expect(data.fees.summary.toPay.count).toBe(0);
    expect(data.fees.next).toBeNull();
    expect(data.attendance.last30.counts.absent).toBe(0);
    expect(data.unread).toBe(0);
  });
});
