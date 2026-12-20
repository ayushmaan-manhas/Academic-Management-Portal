import { existsSync } from 'node:fs';
import type { Express } from 'express';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  AdminStudent,
  AdminStudentRow,
  CreatedStudent,
  Material,
  MyCourse,
  MyProfile,
  PublicStats,
  TemporaryPassword,
} from '@study-shack/shared';
import { createApp } from '../../app.js';
import { JobModel } from '../../jobs/job.model.js';
import { istDateOf } from '../../lib/dates.js';
import { privateFilePath } from '../../lib/files.js';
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
import { SessionModel } from '../auth/session.model.js';
import { BranchModel } from '../branches/branch.model.js';
import { CourseModel } from '../courses/course.model.js';
import { MaterialModel } from '../courses/material.model.js';
import { resetStatsCache } from '../public/public.service.js';
import { UserModel } from '../users/user.model.js';
import { CounterModel } from './counter.model.js';
import { EnrollmentModel } from './enrollment.model.js';
import { StudentModel } from './student.model.js';

let app: Express;
let branchId: string;
const YEAR = istDateOf(new Date()).slice(0, 4);
const PASSWORD = 'a-good-password-1';

beforeAll(async () => {
  await startTestDatabase();
  // The uniqueness tests depend on these indexes being built.
  await Promise.all([UserModel.init(), StudentModel.init(), EnrollmentModel.init()]);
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
    CounterModel.deleteMany({}),
    CourseModel.deleteMany({}),
    MaterialModel.deleteMany({}),
    BranchModel.deleteMany({}),
    SessionModel.deleteMany({}),
    JobModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
  ]);
  resetStatsCache();
  branchId = (await createBranch({ name: 'Sector 17' })).id;
});

// ---------- Helpers ----------

let usernames = 0;

function details(overrides: Record<string, unknown> = {}) {
  usernames += 1;
  return {
    name: 'Meera Sharma',
    dateOfBirth: '2012-08-21',
    school: 'St. Anne’s Convent School',
    board: 'CBSE',
    classLevel: '8',
    subjects: 'Maths and science',
    phone: '',
    email: '',
    parent: {
      name: 'Anita Sharma',
      relation: 'mother',
      phone: '98765 43210',
      email: 'Anita@Example.com',
    },
    address: {
      line1: '12 Model Town',
      area: 'Sector 17',
      city: 'Chandigarh',
      state: 'Chandigarh',
      pincode: '160017',
    },
    branchId,
    username: `meera${usernames}`,
    ...overrides,
  };
}

const registration = (overrides: Record<string, unknown> = {}) => ({
  ...details(overrides),
  password: PASSWORD,
  consent: true,
  ...overrides,
});

const register = (body: Record<string, unknown>) =>
  request(app).post('/api/v1/registrations').send(body);

// Registers a student and returns the id of their record.
async function pendingStudent(overrides: Record<string, unknown> = {}) {
  const body = registration(overrides);
  const res = await register(body);
  if (res.status !== 201) throw new Error(`Could not register: ${JSON.stringify(res.body)}`);
  const user = await UserModel.findOne({ username: body.username }).lean();
  const student = await StudentModel.findOne({ userId: user?._id }).lean();
  if (!student) throw new Error('The registration saved no student.');
  return { id: String(student._id), username: body.username };
}

const approve = (token: string, id: string, body: Record<string, unknown> = {}) =>
  request(app).post(`/api/v1/admin/registrations/${id}/approve`).set(bearer(token)).send(body);

// An approved student who can sign in.
async function activeStudent(token: string, overrides: Record<string, unknown> = {}) {
  const pending = await pendingStudent(overrides);
  const res = await approve(token, pending.id);
  if (res.status !== 200) throw new Error(`Could not approve: ${JSON.stringify(res.body)}`);
  return pending;
}

let courses = 0;

async function createCourse(overrides: Record<string, unknown> = {}) {
  courses += 1;
  const subject = `Subject ${courses}`;
  const name = `CBSE-8-${subject}`;
  return CourseModel.create({
    board: 'CBSE',
    classLevel: '8',
    subject,
    name,
    nameKey: name.toLowerCase(),
    branchIds: [branchId],
    ...overrides,
  });
}

const setCourses = (token: string, id: string, enrollments: unknown[]) =>
  request(app)
    .put(`/api/v1/admin/students/${id}/enrollments`)
    .set(bearer(token))
    .send({ enrollments });

const emailsTo = async (address: string) =>
  (await JobModel.find({ 'payload.to': address }).lean()).map(
    (job) => job.payload as { subject: string; text: string; to: string[] },
  );

const errorOf = (res: request.Response) => (res.body as Envelope).error;

// ---------- Registration ----------

describe('registering from the website', () => {
  it('saves a pending account and tells the family and the teacher', async () => {
    await createUser({ role: 'admin', email: 'teacher@example.com' });
    const body = registration();

    const res = await register(body);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({ data: { received: true } });
    const user = await UserModel.findOne({ username: body.username }).lean();
    expect(user).toMatchObject({ role: 'student', status: 'pending', name: 'Meera Sharma' });
    // The password is stored only as a hash.
    expect(user?.passwordHash).not.toContain(PASSWORD);
    const student = await StudentModel.findOne({ userId: user?._id }).lean();
    expect(student).toMatchObject({
      board: 'CBSE',
      classLevel: '8',
      dateOfBirth: '2012-08-21',
      // The phone is stored as digits, the email in lowercase.
      parent: {
        name: 'Anita Sharma',
        relation: 'mother',
        phone: '9876543210',
        email: 'anita@example.com',
      },
    });
    expect(student?.admissionNo).toBeUndefined();

    expect((await emailsTo('anita@example.com'))[0]?.subject).toBe('We got your registration');
    const toTeacher = (await emailsTo('teacher@example.com'))[0];
    expect(toTeacher?.subject).toBe('New registration: Meera Sharma');
    expect(toTeacher?.text).toContain(`/admin/students/${String(student?._id)}`);
  });

  it('keeps a pending account out, and says why only after the password is right', async () => {
    const { username } = await pendingStudent();
    const login = (password: string) =>
      request(app).post('/api/v1/auth/login').send({ username, password });

    // A wrong password gets the same answer as for any other account.
    const wrong = await login('not-the-password');
    expect(wrong.status).toBe(401);
    expect(errorOf(wrong)?.code).toBe('INVALID_CREDENTIALS');

    const right = await login(PASSWORD);
    expect(right.status).toBe(403);
    expect(errorOf(right)?.code).toBe('ACCOUNT_PENDING');
    expect(right.headers['set-cookie']).toBeUndefined();
  });

  it('refuses a username that is taken, and can be asked beforehand', async () => {
    const { username } = await pendingStudent();
    const check = (value: string) =>
      request(app).get('/api/v1/registrations/username-available').query({ username: value });

    expect((await check(username)).body).toEqual({ data: { available: false } });
    // Usernames are compared in lowercase.
    expect((await check(username.toUpperCase())).body).toEqual({ data: { available: false } });
    expect((await check('someone.new')).body).toEqual({ data: { available: true } });
    expect((await check('no spaces')).status).toBe(400);

    const res = await register(registration({ username }));
    expect(res.status).toBe(409);
    expect(errorOf(res)?.code).toBe('USERNAME_TAKEN');
    expect(errorOf(res)?.fields?.username).toBeDefined();
    expect(await StudentModel.countDocuments()).toBe(1);
  });

  it('lets only one of two registrations take the same username at the same moment', async () => {
    const results = await Promise.all([
      register(registration({ username: 'twin' })),
      register(registration({ username: 'twin' })),
      register(registration({ username: 'twin' })),
    ]);

    expect(results.map((res) => res.status).sort()).toEqual([201, 409, 409]);
    expect(await UserModel.countDocuments({ username: 'twin' })).toBe(1);
    // No student record is left without its login.
    expect(await StudentModel.countDocuments()).toBe(1);
  });

  it('checks what is typed', async () => {
    const noEmail = await register(
      registration({
        parent: { name: 'Anita Sharma', relation: 'mother', phone: '9876543210', email: '' },
      }),
    );
    expect(noEmail.status).toBe(400);
    expect(errorOf(noEmail)?.fields?.['parent.email']).toBeDefined();

    const noConsent = await register(registration({ consent: false }));
    expect(errorOf(noConsent)?.fields?.consent).toBeDefined();

    const baby = await register(registration({ dateOfBirth: `${YEAR}-01-01` }));
    expect(errorOf(baby)?.fields?.dateOfBirth).toBeDefined();
    const notADay = await register(registration({ dateOfBirth: '2012-02-31' }));
    expect(errorOf(notADay)?.fields?.dateOfBirth).toBeDefined();

    const shortPassword = await register(registration({ password: 'short' }));
    expect(errorOf(shortPassword)?.fields?.password).toBeDefined();

    const hidden = await createBranch({ isActive: false });
    const hiddenBranch = await register(registration({ branchId: hidden.id }));
    expect(errorOf(hiddenBranch)?.fields?.branchId).toBeDefined();

    expect(await UserModel.countDocuments({ role: 'student' })).toBe(0);
  });

  it('accepts the student’s own email in place of the parent’s', async () => {
    const res = await register(
      registration({
        email: 'meera@example.com',
        parent: { name: 'Anita Sharma', relation: 'mother', phone: '9876543210', email: '' },
      }),
    );
    expect(res.status).toBe(201);
    expect(await emailsTo('meera@example.com')).toHaveLength(1);
  });

  it('thanks a program that filled the hidden field, and saves nothing', async () => {
    const res = await register(registration({ website: 'https://spam.example' }));
    expect(res.status).toBe(201);
    expect(await UserModel.countDocuments({ role: 'student' })).toBe(0);
    expect(await JobModel.countDocuments()).toBe(0);
  });
});

// ---------- Approval ----------

describe('approving a registration', () => {
  it('lets the student in, with an admission number and an email', async () => {
    const token = await adminToken(app);
    const { id, username } = await pendingStudent();
    await JobModel.deleteMany({});

    const res = await approve(token, id);

    expect(res.status).toBe(200);
    expect((res.body as Envelope<AdminStudent>).data).toMatchObject({
      status: 'active',
      admissionNo: `SS-${YEAR}-0001`,
      enrollments: [],
      rejectReason: null,
    });
    // The password chosen at registration works now.
    expect((await signIn(app, username, PASSWORD)).session.user.username).toBe(username);
    const email = (await emailsTo('anita@example.com'))[0];
    expect(email?.subject).toBe('Your registration is approved');
    expect(email?.text).toContain(`Admission number: SS-${YEAR}-0001`);
    const audit = await AuditLogModel.findOne({ action: 'registration.approved' }).lean();
    expect(audit?.summary).toBe(`Approved Meera Sharma's registration as SS-${YEAR}-0001.`);
  });

  it('can give courses and fees in the same step', async () => {
    const token = await adminToken(app);
    const { id } = await pendingStudent();
    const maths = await createCourse();
    const science = await createCourse();
    await JobModel.deleteMany({});

    const res = await approve(token, id, {
      enrollments: [
        { courseId: maths.id, monthlyFee: 150000 },
        { courseId: science.id, monthlyFee: 120050 },
      ],
    });

    const student = (res.body as Envelope<AdminStudent>).data;
    expect(student?.monthlyTotal).toBe(270050);
    expect(student?.enrollments.map((item) => item.courseName).sort()).toEqual(
      [maths.name, science.name].sort(),
    );
    expect(student?.enrollments[0]).toMatchObject({
      isActive: true,
      startDate: istDateOf(new Date()),
      endDate: null,
    });
    const email = (await emailsTo('anita@example.com'))[0];
    expect(email?.text).toContain(`${maths.name} (₹1,500 a month)`);
    expect(email?.text).toContain(`${science.name} (₹1,200.50 a month)`);
  });

  it('approves nothing when a course in the request cannot be given', async () => {
    const token = await adminToken(app);
    const { id, username } = await pendingStudent();
    const archived = await createCourse({ status: 'archived' });

    const res = await approve(token, id, {
      enrollments: [{ courseId: archived.id, monthlyFee: 100000 }],
    });

    expect(res.status).toBe(400);
    expect(errorOf(res)?.fields?.['enrollments.0.courseId']?.[0]).toContain('archived');
    // The whole approval was undone: still pending, no number taken, no email.
    expect((await UserModel.findOne({ username }).lean())?.status).toBe('pending');
    expect((await StudentModel.findById(id).lean())?.admissionNo).toBeUndefined();
    expect((await CounterModel.findOne().lean())?.seq ?? 0).toBe(0);
  });

  it('cannot be done twice', async () => {
    const token = await adminToken(app);
    const { id } = await pendingStudent();

    const [first, second] = await Promise.all([approve(token, id), approve(token, id)]);

    expect([first.status, second.status].sort()).toEqual([200, 409]);
    expect(await StudentModel.countDocuments({ admissionNo: { $type: 'string' } })).toBe(1);
    expect((await CounterModel.findOne().lean())?.seq).toBe(1);
  });

  it('gives numbers that are unique and in order, even when approvals come together', async () => {
    const token = await adminToken(app);
    const waiting = await Promise.all(Array.from({ length: 6 }, () => pendingStudent()));

    const results = await Promise.all(waiting.map(({ id }) => approve(token, id)));

    expect(results.map((res) => res.status)).toEqual([200, 200, 200, 200, 200, 200]);
    const numbers = results
      .map((res) => (res.body as Envelope<AdminStudent>).data?.admissionNo)
      .sort();
    expect(numbers).toEqual([1, 2, 3, 4, 5, 6].map((n) => `SS-${YEAR}-000${n}`));

    // The next one carries on from there.
    const next = await approve(token, (await pendingStudent()).id);
    expect((next.body as Envelope<AdminStudent>).data?.admissionNo).toBe(`SS-${YEAR}-0007`);
  });

  it('is stopped by the database if a number were ever given twice', async () => {
    const token = await adminToken(app);
    const first = await activeStudent(token);
    const second = await pendingStudent();
    const taken = (await StudentModel.findById(first.id).lean())?.admissionNo;

    await expect(
      StudentModel.updateOne({ _id: second.id }, { $set: { admissionNo: taken } }),
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('is for the admin only', async () => {
    const { id } = await pendingStudent();
    const student = (await signIn(app, (await createUser()).username)).accessToken;

    expect((await request(app).post(`/api/v1/admin/registrations/${id}/approve`)).status).toBe(401);
    expect((await approve(student, id)).status).toBe(403);
    expect(
      (await request(app).get('/api/v1/admin/registrations').set(bearer(student))).status,
    ).toBe(403);
    expect((await request(app).get('/api/v1/admin/students').set(bearer(student))).status).toBe(
      403,
    );
  });
});

describe('rejecting a registration', () => {
  const reject = (token: string, id: string, reason: string) =>
    request(app)
      .post(`/api/v1/admin/registrations/${id}/reject`)
      .set(bearer(token))
      .send({ reason });

  it('needs a reason, tells the family, and keeps the account out', async () => {
    const token = await adminToken(app);
    const { id, username } = await pendingStudent();
    await JobModel.deleteMany({});

    expect((await reject(token, id, '')).status).toBe(400);
    const res = await reject(token, id, 'This branch has no seats left for class 8.');

    expect((res.body as Envelope<AdminStudent>).data).toMatchObject({
      status: 'rejected',
      rejectReason: 'This branch has no seats left for class 8.',
      admissionNo: null,
    });
    const email = (await emailsTo('anita@example.com'))[0];
    expect(email?.subject).toBe('About your registration');
    expect(email?.text).toContain('Reason: This branch has no seats left for class 8.');

    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ username, password: PASSWORD });
    expect(login.status).toBe(403);
    expect(errorOf(login)?.code).toBe('ACCOUNT_REJECTED');
    expect((await reject(token, id, 'A second time.')).status).toBe(409);
  });

  it('can still be approved afterwards, but an approved one cannot be rejected', async () => {
    const token = await adminToken(app);
    const { id, username } = await pendingStudent();
    await reject(token, id, 'No seats left this term.');

    const approved = await approve(token, id);
    expect((approved.body as Envelope<AdminStudent>).data).toMatchObject({
      status: 'active',
      rejectReason: null,
    });
    expect((await signIn(app, username, PASSWORD)).accessToken).toBeTruthy();

    const res = await reject(token, id, 'Changed my mind.');
    expect(res.status).toBe(409);
    expect(errorOf(res)?.code).toBe('INVALID_STATE');
  });
});

describe('the registrations queue', () => {
  it('lists who is waiting, oldest first, and counts them', async () => {
    const token = await adminToken(app);
    const first = await pendingStudent({ name: 'Zoya Khan' });
    const second = await pendingStudent({ name: 'Aarav Mehta' });
    await activeStudent(token, { name: 'Already In' });
    const list = async (query: Record<string, string> = {}) =>
      (await request(app).get('/api/v1/admin/registrations').set(bearer(token)).query(query))
        .body as Envelope<AdminStudentRow[]>;

    const waiting = await list();
    expect(waiting.data?.map((row) => row.id)).toEqual([first.id, second.id]);
    expect(waiting.data?.[0]).toMatchObject({
      name: 'Zoya Khan',
      status: 'pending',
      admissionNo: null,
      board: 'CBSE',
      classLevel: '8',
      branch: { id: branchId, name: 'Sector 17' },
      parent: { name: 'Anita Sharma', phone: '9876543210' },
    });
    expect(waiting.meta?.total).toBe(2);

    const count = await request(app).get('/api/v1/admin/registrations/count').set(bearer(token));
    expect(count.body).toEqual({ data: { pending: 2 } });
    expect((await list({ status: 'rejected' })).data).toEqual([]);
  });
});

// ---------- The admin adds a student ----------

describe('adding a student as the admin', () => {
  const add = (token: string, body: Record<string, unknown>) =>
    request(app).post('/api/v1/admin/students').set(bearer(token)).send(body);

  it('creates an active account whose temporary password must be changed first', async () => {
    const token = await adminToken(app);
    const body = details();

    const res = await add(token, body);

    expect(res.status).toBe(201);
    const created = (res.body as Envelope<CreatedStudent>).data;
    expect(created?.student).toMatchObject({
      status: 'active',
      admissionNo: `SS-${YEAR}-0001`,
      mustChangePassword: true,
    });
    expect(created?.temporaryPassword).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
    expect(created?.emailedTo).toEqual([]);
    // Only the hash is kept.
    const user = await UserModel.findOne({ username: body.username }).lean();
    expect(user?.passwordHash).not.toContain(created?.temporaryPassword ?? '');
    expect(await JobModel.countDocuments()).toBe(0);

    // The temporary password signs in, but opens nothing until it is replaced.
    const signedIn = await signIn(app, body.username, created?.temporaryPassword);
    expect(signedIn.session.user.mustChangePassword).toBe(true);
    const blocked = await request(app).get('/api/v1/me/profile').set(bearer(signedIn.accessToken));
    expect(blocked.status).toBe(403);
    expect(errorOf(blocked)?.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const changed = await request(app)
      .post('/api/v1/auth/change-password')
      .set(bearer(signedIn.accessToken))
      .send({ currentPassword: created?.temporaryPassword, newPassword: PASSWORD });
    const fresh = (changed.body as Envelope<{ accessToken: string }>).data?.accessToken ?? '';
    expect((await request(app).get('/api/v1/me/profile').set(bearer(fresh))).status).toBe(200);
  });

  it('emails the temporary password only when asked', async () => {
    const token = await adminToken(app);
    const res = await add(token, details({ email: 'meera@example.com', emailPassword: true }));

    const created = (res.body as Envelope<CreatedStudent>).data;
    expect(created?.emailedTo.sort()).toEqual(['anita@example.com', 'meera@example.com']);
    const email = (await emailsTo('meera@example.com'))[0];
    expect(email?.subject).toBe('Your Study Shack account is ready');
    expect(email?.text).toContain(`Temporary password: ${created?.temporaryPassword ?? '?'}`);
  });

  it('refuses a taken username and an unknown branch', async () => {
    const token = await adminToken(app);
    const { username } = await pendingStudent();

    const taken = await add(token, details({ username }));
    expect(taken.status).toBe(409);
    expect(errorOf(taken)?.fields?.username).toBeDefined();

    const noBranch = await add(token, details({ branchId: '64b000000000000000000001' }));
    expect(noBranch.status).toBe(400);
    expect(errorOf(noBranch)?.fields?.branchId).toBeDefined();
    // Neither attempt used up an admission number.
    expect((await CounterModel.findOne().lean())?.seq ?? 0).toBe(0);
  });
});

// ---------- The students list ----------

describe('the list of students', () => {
  it('searches, filters and pages, and leaves out registrations', async () => {
    const token = await adminToken(app);
    const mohali = await createBranch({ name: 'Phase 7', city: 'Mohali' });
    const zoya = await activeStudent(token, {
      name: 'Zoya Khan',
      parent: {
        name: 'Imran Khan',
        relation: 'father',
        phone: '9811122233',
        email: 'imran@example.com',
      },
    });
    const aarav = await activeStudent(token, {
      name: 'aarav Mehta',
      board: 'ICSE',
      classLevel: '10',
      branchId: mohali.id,
    });
    const meera = await activeStudent(token, { name: 'Meera Sharma' });
    await pendingStudent({ name: 'Still Waiting' });
    const course = await createCourse();
    await setCourses(token, meera.id, [{ courseId: course.id, monthlyFee: 150000 }]);
    await request(app).post(`/api/v1/admin/students/${zoya.id}/disable`).set(bearer(token));

    const list = async (query: Record<string, string> = {}) =>
      (await request(app).get('/api/v1/admin/students').set(bearer(token)).query(query))
        .body as Envelope<AdminStudentRow[]>;
    const names = async (query: Record<string, string>) =>
      (await list(query)).data?.map((row) => row.name);

    // By name, whatever its case; the waiting registration is not a student yet.
    expect(await names({})).toEqual(['aarav Mehta', 'Meera Sharma', 'Zoya Khan']);
    expect((await list({})).data?.[1]).toMatchObject({
      id: meera.id,
      courseCount: 1,
      monthlyTotal: 150000,
      status: 'active',
    });

    expect(await names({ q: 'zoya' })).toEqual(['Zoya Khan']);
    expect(await names({ q: zoya.username })).toEqual(['Zoya Khan']);
    expect(await names({ q: '98111' })).toEqual(['Zoya Khan']);
    expect(await names({ q: `SS-${YEAR}-0002` })).toEqual(['aarav Mehta']);
    // What is typed is searched for as text, not run as a pattern.
    expect(await names({ q: '.*' })).toEqual([]);

    expect(await names({ branchId: mohali.id })).toEqual(['aarav Mehta']);
    expect(await names({ board: 'icse' })).toEqual(['aarav Mehta']);
    expect(await names({ classLevel: '8' })).toEqual(['Meera Sharma', 'Zoya Khan']);
    expect(await names({ courseId: course.id })).toEqual(['Meera Sharma']);
    expect(await names({ status: 'disabled' })).toEqual(['Zoya Khan']);
    expect(await names({ status: 'active' })).toEqual(['aarav Mehta', 'Meera Sharma']);

    const paged = await list({ limit: '2', page: '2' });
    expect(paged.data?.map((row) => row.name)).toEqual(['Zoya Khan']);
    expect(paged.meta).toEqual({ page: 2, limit: 2, total: 3 });
    expect(aarav.id).toBeTruthy();
  });
});

// ---------- Editing ----------

describe('editing a student', () => {
  it('saves the details and moves current courses with the student to a new branch', async () => {
    const token = await adminToken(app);
    const { id } = await activeStudent(token);
    const course = await createCourse();
    await setCourses(token, id, [{ courseId: course.id, monthlyFee: 100000 }]);
    const mohali = await createBranch({ name: 'Phase 7', city: 'Mohali' });

    const res = await request(app)
      .patch(`/api/v1/admin/students/${id}`)
      .set(bearer(token))
      .send({ ...details(), name: 'Meera S. Sharma', classLevel: '9', branchId: mohali.id });

    expect((res.body as Envelope<AdminStudent>).data).toMatchObject({
      name: 'Meera S. Sharma',
      classLevel: '9',
      branch: { id: mohali.id, name: 'Phase 7', city: 'Mohali' },
    });
    expect(String((await EnrollmentModel.findOne().lean())?.branchId)).toBe(mohali.id);
    const audit = await AuditLogModel.findOne({ action: 'student.updated' }).lean();
    expect(audit?.summary).toContain('moved them to another branch');

    const bad = await request(app)
      .patch(`/api/v1/admin/students/${id}`)
      .set(bearer(token))
      .send({ ...details(), branchId: '64b000000000000000000001' });
    expect(bad.status).toBe(400);
    expect((await request(app).get(`/api/v1/admin/students/${id}`).set(bearer(token))).status).toBe(
      200,
    );
  });
});

// ---------- Courses and fees ----------

describe('a student’s courses and fees', () => {
  it('adds courses, changes a fee, and ends a course without losing its history', async () => {
    const token = await adminToken(app);
    const { id } = await activeStudent(token);
    const maths = await createCourse();
    const science = await createCourse();
    const data = (res: request.Response) => (res.body as Envelope<AdminStudent>).data;

    const added = data(
      await setCourses(token, id, [
        { courseId: maths.id, monthlyFee: 150000 },
        { courseId: science.id, monthlyFee: 120000 },
      ]),
    );
    expect(added?.monthlyTotal).toBe(270000);
    expect(added?.enrollments).toHaveLength(2);

    // Science is left out, and the fee for maths goes up.
    const changed = data(await setCourses(token, id, [{ courseId: maths.id, monthlyFee: 180000 }]));
    expect(changed?.monthlyTotal).toBe(180000);
    const ended = changed?.enrollments.find((item) => item.courseId === science.id);
    expect(ended).toMatchObject({ isActive: false, endDate: istDateOf(new Date()) });
    // Current courses are listed before past ones.
    expect(changed?.enrollments.map((item) => item.isActive)).toEqual([true, false]);
    const audit = await AuditLogModel.findOne({ action: 'student.enrollments_changed' })
      .sort({ at: -1 })
      .lean();
    expect(audit?.summary).toBe(
      `Changed Meera Sharma's courses: ended ${science.name}; changed the fee of ${maths.name} (now ₹1,800 a month).`,
    );

    // Joining science again starts a new enrollment; the ended one stays as history.
    const rejoined = data(
      await setCourses(token, id, [
        { courseId: maths.id, monthlyFee: 180000 },
        { courseId: science.id, monthlyFee: 100000 },
      ]),
    );
    expect(rejoined?.enrollments.filter((item) => item.courseId === science.id)).toHaveLength(2);
    expect(rejoined?.monthlyTotal).toBe(280000);

    // Saving the same list again changes nothing and writes no audit entry.
    const before = await AuditLogModel.countDocuments({ action: 'student.enrollments_changed' });
    await setCourses(token, id, [
      { courseId: maths.id, monthlyFee: 180000 },
      { courseId: science.id, monthlyFee: 100000 },
    ]);
    expect(await AuditLogModel.countDocuments({ action: 'student.enrollments_changed' })).toBe(
      before,
    );
  });

  it('refuses a course that cannot be given', async () => {
    const token = await adminToken(app);
    const { id } = await activeStudent(token);
    const maths = await createCourse();
    const old = await createCourse({ status: 'archived' });

    const archived = await setCourses(token, id, [{ courseId: old.id, monthlyFee: 100000 }]);
    expect(archived.status).toBe(400);
    expect(errorOf(archived)?.fields?.['enrollments.0.courseId']).toBeDefined();

    const missing = await setCourses(token, id, [
      { courseId: maths.id, monthlyFee: 100000 },
      { courseId: '64b000000000000000000001', monthlyFee: 100000 },
    ]);
    expect(errorOf(missing)?.fields?.['enrollments.1.courseId']).toBeDefined();
    // Nothing was saved from the list that had one bad row.
    expect(await EnrollmentModel.countDocuments()).toBe(0);

    const twice = await setCourses(token, id, [
      { courseId: maths.id, monthlyFee: 100000 },
      { courseId: maths.id, monthlyFee: 120000 },
    ]);
    expect(twice.status).toBe(400);
    const fraction = await setCourses(token, id, [{ courseId: maths.id, monthlyFee: 1500.5 }]);
    expect(fraction.status).toBe(400);
    const negative = await setCourses(token, id, [{ courseId: maths.id, monthlyFee: -1 }]);
    expect(negative.status).toBe(400);
  });

  it('lets a student already in an archived course stay in it', async () => {
    const token = await adminToken(app);
    const { id } = await activeStudent(token);
    const maths = await createCourse();
    await setCourses(token, id, [{ courseId: maths.id, monthlyFee: 100000 }]);
    await CourseModel.updateOne({ _id: maths.id }, { status: 'archived' });

    const res = await setCourses(token, id, [{ courseId: maths.id, monthlyFee: 110000 }]);

    expect(res.status).toBe(200);
    expect((res.body as Envelope<AdminStudent>).data?.monthlyTotal).toBe(110000);
  });

  it('waits for approval', async () => {
    const token = await adminToken(app);
    const { id } = await pendingStudent();
    const maths = await createCourse();

    const res = await setCourses(token, id, [{ courseId: maths.id, monthlyFee: 100000 }]);

    expect(res.status).toBe(409);
    expect(errorOf(res)?.code).toBe('INVALID_STATE');
  });

  it('is kept to one current enrollment for each course by the database', async () => {
    const token = await adminToken(app);
    const { id } = await activeStudent(token);
    const maths = await createCourse();
    const row = {
      studentId: id,
      courseId: maths.id,
      branchId,
      monthlyFee: 100000,
      startDate: '2026-12-01',
    };
    await EnrollmentModel.create({ ...row, isActive: false, endDate: '2026-12-05' });
    await EnrollmentModel.create(row);
    await expect(EnrollmentModel.create(row)).rejects.toMatchObject({ code: 11000 });
  });

  it('stops a course that has had students from being deleted', async () => {
    const token = await adminToken(app);
    const { id } = await activeStudent(token);
    const maths = await createCourse();
    await setCourses(token, id, [{ courseId: maths.id, monthlyFee: 100000 }]);
    await setCourses(token, id, []);

    const res = await request(app).delete(`/api/v1/admin/courses/${maths.id}`).set(bearer(token));

    expect(res.status).toBe(409);
    expect(errorOf(res)?.code).toBe('COURSE_IN_USE');
    expect(await CourseModel.countDocuments()).toBe(1);
  });
});

// ---------- The account ----------

describe('a student’s account', () => {
  it('gets a new temporary password, which signs every device out', async () => {
    const token = await adminToken(app);
    const { id, username } = await activeStudent(token, { email: 'meera@example.com' });
    const old = await signIn(app, username, PASSWORD);
    await JobModel.deleteMany({});

    const res = await request(app)
      .post(`/api/v1/admin/students/${id}/reset-password`)
      .set(bearer(token))
      .send({ emailPassword: true });

    const reset = (res.body as Envelope<TemporaryPassword>).data;
    expect(reset?.emailedTo.sort()).toEqual(['anita@example.com', 'meera@example.com']);
    expect((await emailsTo('meera@example.com'))[0]?.subject).toBe(
      'Your Study Shack password was reset',
    );

    // The old password, the old access token and the old refresh token all stop.
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ username, password: PASSWORD });
    expect(login.status).toBe(401);
    expect((await request(app).get('/api/v1/auth/me').set(bearer(old.accessToken))).status).toBe(
      401,
    );
    const refresh = await request(app).post('/api/v1/auth/refresh').set('Cookie', old.cookie);
    expect(refresh.status).toBe(401);

    const signedIn = await signIn(app, username, reset?.temporaryPassword);
    expect(signedIn.session.user.mustChangePassword).toBe(true);
    const audit = await AuditLogModel.findOne({ action: 'student.password_reset' }).lean();
    expect(audit?.summary).toBe("Reset Meera Sharma's password.");
    // The password itself is never written to the audit log.
    expect(JSON.stringify(audit)).not.toContain(reset?.temporaryPassword ?? '?');
  });

  it('can be disabled and enabled again', async () => {
    const token = await adminToken(app);
    const { id, username } = await activeStudent(token);
    const session = await signIn(app, username, PASSWORD);
    const post = (action: string) =>
      request(app).post(`/api/v1/admin/students/${id}/${action}`).set(bearer(token));

    const disabled = await post('disable');
    expect((disabled.body as Envelope<AdminStudent>).data?.status).toBe('disabled');
    expect((await post('disable')).status).toBe(409);

    // The student is out at once, not when their token runs out.
    expect(
      (await request(app).get('/api/v1/me/profile').set(bearer(session.accessToken))).status,
    ).toBe(401);
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ username, password: PASSWORD });
    expect(errorOf(login)?.code).toBe('ACCOUNT_DISABLED');
    // Nothing was deleted.
    expect(await StudentModel.countDocuments()).toBe(1);

    const enabled = await post('enable');
    expect((enabled.body as Envelope<AdminStudent>).data?.status).toBe('active');
    expect((await signIn(app, username, PASSWORD)).accessToken).toBeTruthy();
    expect(await AuditLogModel.countDocuments({ action: /^student\.(disabled|enabled)$/ })).toBe(2);
  });

  it('sends a forgotten-password link to the parent when the student has no email', async () => {
    const token = await adminToken(app);
    const { username } = await activeStudent(token);
    await JobModel.deleteMany({});

    await request(app).post('/api/v1/auth/forgot-password').send({ username });

    expect((await emailsTo('anita@example.com'))[0]?.subject).toBe(
      'Reset your Study Shack password',
    );
  });

  it('counts only students who have been let in', async () => {
    const token = await adminToken(app);
    await activeStudent(token);
    await pendingStudent();
    resetStatsCache();

    const stats = await request(app).get('/api/v1/public/stats');
    expect((stats.body as Envelope<PublicStats>).data?.students).toBe(1);
  });

  it('keeps a branch that has students from being deleted', async () => {
    const token = await adminToken(app);
    await pendingStudent();

    const res = await request(app).delete(`/api/v1/admin/branches/${branchId}`).set(bearer(token));

    expect(res.status).toBe(409);
    expect(errorOf(res)?.code).toBe('BRANCH_HAS_STUDENTS');
    expect(await BranchModel.countDocuments()).toBe(1);
  });
});

// ---------- The student's own pages ----------

describe('a student’s own profile', () => {
  it('shows their own record and lets them change only their contact details', async () => {
    const token = await adminToken(app);
    const { id, username } = await activeStudent(token);
    const other = await activeStudent(token, { name: 'Someone Else' });
    const course = await createCourse();
    await setCourses(token, id, [{ courseId: course.id, monthlyFee: 150000 }]);
    const me = (await signIn(app, username, PASSWORD)).accessToken;

    const profile = await request(app).get('/api/v1/me/profile').set(bearer(me));
    expect((profile.body as Envelope<MyProfile>).data).toMatchObject({
      id,
      name: 'Meera Sharma',
      admissionNo: `SS-${YEAR}-0001`,
      branch: { name: 'Sector 17' },
      monthlyTotal: 150000,
      enrollments: [{ courseName: course.name, monthlyFee: 150000 }],
    });

    const res = await request(app)
      .patch('/api/v1/me/profile')
      .set(bearer(me))
      .send({
        phone: '9000011111',
        email: 'Meera@Example.com',
        address: { ...details().address, line1: '7 New Colony' },
        parent: { phone: '9888877777', email: '' },
        // Fields a student may not change are simply not read.
        name: 'Principal Sharma',
        classLevel: '12',
        admissionNo: 'SS-2000-0001',
        status: 'active',
        id: other.id,
      });

    expect((res.body as Envelope<MyProfile>).data).toMatchObject({
      id,
      name: 'Meera Sharma',
      classLevel: '8',
      admissionNo: `SS-${YEAR}-0001`,
      phone: '9000011111',
      email: 'meera@example.com',
      address: { line1: '7 New Colony' },
      parent: { name: 'Anita Sharma', phone: '9888877777', email: null },
    });
    // The other student's record was not touched.
    expect((await StudentModel.findById(other.id).lean())?.address.line1).toBe('12 Model Town');

    // The admin has no student record.
    expect((await request(app).get('/api/v1/me/profile').set(bearer(token))).status).toBe(403);
    expect((await request(app).get('/api/v1/me/profile')).status).toBe(401);
  });

  it('will not let a family remove their last email address', async () => {
    const token = await adminToken(app);
    const { username } = await activeStudent(token);
    const me = (await signIn(app, username, PASSWORD)).accessToken;
    const body = {
      phone: '',
      email: '',
      address: details().address,
      parent: { phone: '9876543210', email: '' },
    };

    const res = await request(app).patch('/api/v1/me/profile').set(bearer(me)).send(body);
    expect(res.status).toBe(400);
    expect(errorOf(res)?.fields?.['parent.email']).toBeDefined();

    // Moving the address from the parent to the student is fine.
    const moved = await request(app)
      .patch('/api/v1/me/profile')
      .set(bearer(me))
      .send({ ...body, email: 'meera@example.com' });
    expect(moved.status).toBe(200);

    // A student the admin added without any email can still save other changes.
    const added = await request(app)
      .post('/api/v1/admin/students')
      .set(bearer(token))
      .send(details({ parent: { ...details().parent, email: '' } }));
    const created = (added.body as Envelope<CreatedStudent>).data;
    const session = await signIn(app, created?.student.username ?? '', created?.temporaryPassword);
    const changed = await request(app)
      .post('/api/v1/auth/change-password')
      .set(bearer(session.accessToken))
      .send({ currentPassword: created?.temporaryPassword, newPassword: PASSWORD });
    const fresh = (changed.body as Envelope<{ accessToken: string }>).data?.accessToken ?? '';
    const saved = await request(app).patch('/api/v1/me/profile').set(bearer(fresh)).send(body);
    expect(saved.status).toBe(200);
  });

  it('keeps a profile photo private to the student and the admin', async () => {
    const token = await adminToken(app);
    const { id, username } = await activeStudent(token);
    const other = await activeStudent(token);
    const me = (await signIn(app, username, PASSWORD)).accessToken;
    const stranger = (await signIn(app, other.username, PASSWORD)).accessToken;
    const picture = await sharp({
      create: { width: 1800, height: 1200, channels: 3, background: '#a77bf3' },
    })
      .jpeg()
      .toBuffer();

    const res = await request(app)
      .put('/api/v1/me/photo')
      .set(bearer(me))
      .attach('photo', picture, 'me.jpg');

    const photo = (res.body as Envelope<MyProfile>).data?.photo;
    expect(photo).toMatchObject({ width: 640, height: 427 });
    expect(photo?.url).toMatch(new RegExp(`^/files/students/${id}/photo\\?v=`));
    const key = (await StudentModel.findById(id).lean())?.photo?.key ?? '';
    expect(key).toMatch(/^students\/[\w-]+\.webp$/);

    const url = `/api/v1${photo?.url ?? ''}`;
    const mine = await request(app).get(url).set(bearer(me)).buffer(true);
    expect(mine.status).toBe(200);
    expect(mine.headers['cache-control']).toBe('private, no-cache');
    expect((await sharp(mine.body as Buffer).metadata()).format).toBe('webp');
    expect((await request(app).get(url).set(bearer(token))).status).toBe(200);
    // Another student and a visitor get nothing, not even "it exists".
    expect((await request(app).get(url).set(bearer(stranger))).status).toBe(404);
    expect((await request(app).get(url)).status).toBe(401);
    expect((await request(app).get(`/uploads/${key}`)).status).toBe(404);

    // A new photo replaces the file; removing it deletes the file.
    await request(app).put('/api/v1/me/photo').set(bearer(me)).attach('photo', picture, 'me.jpg');
    expect(existsSync(privateFilePath(key))).toBe(false);
    const second = (await StudentModel.findById(id).lean())?.photo?.key ?? '';
    const removed = await request(app)
      .delete(`/api/v1/admin/students/${id}/photo`)
      .set(bearer(token));
    expect((removed.body as Envelope<AdminStudent>).data?.photo).toBeNull();
    expect(existsSync(privateFilePath(second))).toBe(false);

    const notAPicture = await request(app)
      .put('/api/v1/me/photo')
      .set(bearer(me))
      .attach('photo', Buffer.from('<script>alert(1)</script>'), 'me.jpg');
    expect(errorOf(notAPicture)?.code).toBe('INVALID_IMAGE');
  });
});

describe('study material for students', () => {
  // A course with one item that has a photo, and two students: one in it, one not.
  async function classroom() {
    const token = await adminToken(app);
    const course = await createCourse();
    const elsewhere = await createCourse();
    const created = await request(app)
      .post(`/api/v1/admin/courses/${course.id}/materials`)
      .set(bearer(token))
      .send({
        title: 'Chapter 1 notes',
        description: 'Read pages 1 to 14.',
        links: [],
        pinned: false,
      });
    const material = (created.body as Envelope<Material>).data;
    const picture = await sharp({
      create: { width: 300, height: 200, channels: 3, background: '#cee286' },
    })
      .png()
      .toBuffer();
    const withPhoto = await request(app)
      .post(`/api/v1/admin/materials/${material?.id ?? ''}/images`)
      .set(bearer(token))
      .attach('images', picture, 'page.png');
    const image = (withPhoto.body as Envelope<Material>).data?.images[0];
    if (!material || !image) throw new Error('Could not prepare the study material.');

    const enrolled = await activeStudent(token);
    const outsider = await activeStudent(token);
    await setCourses(token, enrolled.id, [{ courseId: course.id, monthlyFee: 150000 }]);
    await setCourses(token, outsider.id, [{ courseId: elsewhere.id, monthlyFee: 150000 }]);
    return {
      token,
      course,
      elsewhere,
      material,
      imageUrl: `/api/v1${image.url}`,
      enrolledId: enrolled.id,
      enrolled: (await signIn(app, enrolled.username, PASSWORD)).accessToken,
      outsider: (await signIn(app, outsider.username, PASSWORD)).accessToken,
    };
  }

  const get = (path: string, token: string) =>
    request(app).get(`/api/v1${path}`).set(bearer(token));

  it('opens a course’s material, item and photo to a student enrolled in it', async () => {
    const room = await classroom();

    const mine = await get('/me/courses', room.enrolled);
    expect((mine.body as Envelope<MyCourse[]>).data).toMatchObject([
      { id: room.course.id, name: room.course.name, monthlyFee: 150000, materialCount: 1 },
    ]);
    expect((mine.body as Envelope<MyCourse[]>).data?.[0]?.latestMaterialAt).toBeTruthy();

    const list = await get(`/me/courses/${room.course.id}/materials`, room.enrolled);
    expect((list.body as Envelope<Material[]>).data?.map((item) => item.title)).toEqual([
      'Chapter 1 notes',
    ]);
    expect((await get(`/me/materials/${room.material.id}`, room.enrolled)).status).toBe(200);
    const photo = await request(app).get(room.imageUrl).set(bearer(room.enrolled));
    expect(photo.status).toBe(200);
    expect(photo.headers['content-type']).toBe('image/webp');
  });

  it('shows a student nothing of a course they are not enrolled in', async () => {
    const room = await classroom();

    const mine = await get('/me/courses', room.outsider);
    expect((mine.body as Envelope<MyCourse[]>).data?.map((course) => course.id)).toEqual([
      room.elsewhere.id,
    ]);

    // The list, the item and the photo all answer "not found", as if they did not exist.
    const list = await get(`/me/courses/${room.course.id}/materials`, room.outsider);
    expect(list.status).toBe(404);
    expect(errorOf(list)?.code).toBe('COURSE_NOT_FOUND');
    const item = await get(`/me/materials/${room.material.id}`, room.outsider);
    expect(item.status).toBe(404);
    expect(errorOf(item)?.code).toBe('MATERIAL_NOT_FOUND');
    const photo = await request(app).get(room.imageUrl).set(bearer(room.outsider));
    expect(photo.status).toBe(404);
    expect(errorOf(photo)?.code).toBe('FILE_NOT_FOUND');

    // The admin's routes stay shut to every student.
    const adminList = await get(`/admin/courses/${room.course.id}/materials`, room.enrolled);
    expect(adminList.status).toBe(403);
  });

  it('closes again when the enrollment ends', async () => {
    const room = await classroom();
    await setCourses(room.token, room.enrolledId, []);

    expect((await get('/me/courses', room.enrolled)).body).toEqual({ data: [] });
    expect((await get(`/me/courses/${room.course.id}/materials`, room.enrolled)).status).toBe(404);
    expect((await get(`/me/materials/${room.material.id}`, room.enrolled)).status).toBe(404);
    expect((await request(app).get(room.imageUrl).set(bearer(room.enrolled))).status).toBe(404);
  });

  it('hides an archived course from its students', async () => {
    const room = await classroom();
    await request(app)
      .post(`/api/v1/admin/courses/${room.course.id}/archive`)
      .set(bearer(room.token));

    expect((await get('/me/courses', room.enrolled)).body).toEqual({ data: [] });
    expect((await get(`/me/courses/${room.course.id}/materials`, room.enrolled)).status).toBe(404);
    expect((await request(app).get(room.imageUrl).set(bearer(room.enrolled))).status).toBe(404);
    // The admin still sees it.
    expect((await request(app).get(room.imageUrl).set(bearer(room.token))).status).toBe(200);
  });
});
