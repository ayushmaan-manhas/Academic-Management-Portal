import type { Express } from 'express';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  AudiencePreview,
  InboxItem as InboxItemView,
  NotificationRecipient,
  SentNotification,
  UnreadCount,
} from '@study-shack/shared';
import { createApp } from '../../app.js';
import { JobModel } from '../../jobs/job.model.js';
import { createWorker, MAX_ATTEMPTS } from '../../jobs/worker.js';
import type { Mailer } from '../../lib/mail/mailer.js';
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
import { ContactMessageModel } from '../contact/contact-message.model.js';
import { CourseModel } from '../courses/course.model.js';
import { MaterialModel } from '../courses/material.model.js';
import { EnrollmentModel } from '../students/enrollment.model.js';
import { StudentModel } from '../students/student.model.js';
import { UserModel, type UserDocument } from '../users/user.model.js';
import { InboxModel, NotificationModel } from './notification.model.js';

let app: Express;
let branchId: string;

beforeAll(async () => {
  await startTestDatabase();
  await Promise.all([UserModel.init(), StudentModel.init(), InboxModel.init()]);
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
    ContactMessageModel.deleteMany({}),
    NotificationModel.deleteMany({}),
    InboxModel.deleteMany({}),
    JobModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
  ]);
  branchId = (await createBranch({ name: 'Sector 17' })).id;
});

// ---------- Helpers ----------

interface StudentOptions {
  name?: string;
  status?: UserDocument['status'];
  branchId?: string;
  board?: string;
  classLevel?: string;
  email?: string | null;
  parentEmail?: string | null;
}

interface TestStudent {
  // The student record's id, which audiences use.
  id: string;
  user: UserDocument;
}

// A student straight in the database: a login and the record that points at it.
async function createStudent(options: StudentOptions = {}): Promise<TestStudent> {
  const user = await createUser({
    ...(options.name ? { name: options.name } : {}),
    status: options.status ?? 'active',
    email: options.email ?? null,
  });
  const student = await StudentModel.create({
    userId: user._id,
    branchId: options.branchId ?? branchId,
    board: options.board ?? 'CBSE',
    classLevel: options.classLevel ?? '8',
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
  return { id: student.id, user };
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

const enroll = (student: TestStudent, courseId: string, isActive = true) =>
  EnrollmentModel.create({
    studentId: student.id,
    courseId,
    branchId,
    monthlyFee: 150000,
    startDate: '2026-04-01',
    endDate: isActive ? null : '2026-06-30',
    isActive,
  });

const message = (audience: Record<string, unknown>, overrides: Record<string, unknown> = {}) => ({
  title: 'Holiday on Friday',
  body: 'The academy is closed on Friday.\nClasses are back on Saturday.',
  link: '',
  sendEmail: false,
  audience,
  ...overrides,
});

function send(token: string, payload: Record<string, unknown>, photos: Buffer[] = []) {
  const req = request(app)
    .post('/api/v1/admin/notifications')
    .set(bearer(token))
    .field('payload', JSON.stringify(payload));
  for (const photo of photos) req.attach('images', photo, 'photo.png');
  return req;
}

async function sent(token: string, payload: Record<string, unknown>, photos: Buffer[] = []) {
  const res = await send(token, payload, photos);
  if (res.status !== 201) throw new Error(`Sending failed: ${res.status} ${res.text}`);
  return (res.body as Envelope<SentNotification>).data as SentNotification;
}

const preview = async (token: string, audience: Record<string, unknown>) =>
  request(app).post('/api/v1/admin/notifications/preview').set(bearer(token)).send({ audience });

const tokenOf = async (user: UserDocument): Promise<string> =>
  (await signIn(app, user.username)).accessToken;

async function inboxOf(token: string, query = ''): Promise<InboxItemView[]> {
  const res = await request(app).get(`/api/v1/me/notifications${query}`).set(bearer(token));
  expect(res.status).toBe(200);
  return (res.body as Envelope<InboxItemView[]>).data ?? [];
}

async function unreadOf(token: string): Promise<number | undefined> {
  const res = await request(app).get('/api/v1/me/notifications/unread-count').set(bearer(token));
  return (res.body as Envelope<UnreadCount>).data?.unread;
}

// The logins that hold an inbox item of this message, as names in order.
async function namesReached(notificationId: string): Promise<string[]> {
  const items = await InboxModel.find({ notificationId }).lean();
  const users = await UserModel.find({ _id: { $in: items.map((item) => item.userId) } }).lean();
  return users.map((user) => user.name).sort();
}

const photo = (): Promise<Buffer> =>
  sharp({ create: { width: 40, height: 30, channels: 3, background: '#a77bf3' } })
    .png()
    .toBuffer();

const errorOf = (res: request.Response) => (res.body as Envelope).error;

// ---------- Who a message reaches ----------

describe('choosing who a message is for', () => {
  it('reaches exactly the active students who are in the course now', async () => {
    const token = await adminToken(app);
    const maths = await createCourse();
    const science = await createCourse();

    const asha = await createStudent({ name: 'Asha' });
    const bela = await createStudent({ name: 'Bela' });
    const left = await createStudent({ name: 'Left the course' });
    const other = await createStudent({ name: 'Other course' });
    const disabled = await createStudent({ name: 'Disabled', status: 'disabled' });
    const pending = await createStudent({ name: 'Pending', status: 'pending' });
    await Promise.all([
      enroll(asha, maths.id),
      enroll(bela, maths.id),
      enroll(left, maths.id, false),
      enroll(other, science.id),
      enroll(disabled, maths.id),
      enroll(pending, maths.id),
    ]);

    const looked = await preview(token, { type: 'course', courseId: maths.id });
    expect((looked.body as Envelope<AudiencePreview>).data).toEqual({
      count: 2,
      withEmail: 0,
      label: maths.name,
    });

    const notification = await sent(token, message({ type: 'course', courseId: maths.id }));
    expect(notification).toMatchObject({
      kind: 'announcement',
      audience: { type: 'course', label: maths.name },
      recipientCount: 2,
      readCount: 0,
    });
    expect(await namesReached(notification.id)).toEqual(['Asha', 'Bela']);

    // In the inbox of someone it went to, and of nobody else.
    const mine = await inboxOf(await tokenOf(asha.user));
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      notificationId: notification.id,
      title: 'Holiday on Friday',
      kind: 'announcement',
      readAt: null,
    });
    expect(await inboxOf(await tokenOf(left.user))).toEqual([]);
    expect(await inboxOf(await tokenOf(other.user))).toEqual([]);
  });

  it('can be one student, chosen students, a branch, a class or everyone', async () => {
    const token = await adminToken(app);
    const mohali = await createBranch({ name: 'Phase 7', city: 'Mohali' });
    const asha = await createStudent({ name: 'Asha' });
    await createStudent({ name: 'Bela', classLevel: '9' });
    const chitra = await createStudent({ name: 'Chitra', branchId: mohali.id, board: 'ICSE' });
    const disabled = await createStudent({ name: 'Disabled', status: 'disabled' });

    const one = await sent(token, message({ type: 'student', studentId: asha.id }));
    expect(one.audience).toEqual({ type: 'student', label: 'Asha' });
    expect(await namesReached(one.id)).toEqual(['Asha']);

    // A disabled student in the list is left out, and the label counts who is left.
    const some = await sent(
      token,
      message({ type: 'students', studentIds: [asha.id, chitra.id, disabled.id] }),
    );
    expect(some.audience).toEqual({ type: 'students', label: '2 students' });
    expect(await namesReached(some.id)).toEqual(['Asha', 'Chitra']);

    const branch = await sent(token, message({ type: 'branch', branchId: mohali.id }));
    expect(branch.audience).toEqual({ type: 'branch', label: 'Phase 7, Mohali' });
    expect(await namesReached(branch.id)).toEqual(['Chitra']);

    // The board is matched whatever the capitals.
    const group = await sent(token, message({ type: 'class', board: 'cbse', classLevel: '8' }));
    expect(await namesReached(group.id)).toEqual(['Asha']);

    const all = await sent(token, message({ type: 'all' }));
    expect(all.audience).toEqual({ type: 'all', label: 'Everyone' });
    expect(await namesReached(all.id)).toEqual(['Asha', 'Bela', 'Chitra']);
  });

  it('refuses a choice that holds nobody, or that does not exist', async () => {
    const token = await adminToken(app);
    const course = await createCourse();
    await createStudent();

    const empty = await send(token, message({ type: 'course', courseId: course.id }));
    expect(empty.status).toBe(400);
    expect(errorOf(empty)?.code).toBe('NO_RECIPIENTS');

    const unknown = 'aaaaaaaaaaaaaaaaaaaaaaaa';
    const noCourse = await send(token, message({ type: 'course', courseId: unknown }));
    expect(noCourse.status).toBe(400);
    expect(errorOf(noCourse)?.fields).toHaveProperty(['audience.courseId']);
    const noBranch = await preview(token, { type: 'branch', branchId: unknown });
    expect(errorOf(noBranch)?.fields).toHaveProperty(['audience.branchId']);
    const noStudent = await preview(token, { type: 'student', studentId: unknown });
    expect(errorOf(noStudent)?.fields).toHaveProperty(['audience.studentId']);

    expect(await NotificationModel.countDocuments()).toBe(0);
    expect(await InboxModel.countDocuments()).toBe(0);
  });

  it('checks the message, and the form it arrives in', async () => {
    const token = await adminToken(app);
    await createStudent();

    const short = await send(token, message({ type: 'all' }, { title: 'A', body: '' }));
    expect(short.status).toBe(400);
    expect(errorOf(short)?.fields).toHaveProperty('title');
    expect(errorOf(short)?.fields).toHaveProperty('body');

    const badLink = await send(token, message({ type: 'all' }, { link: 'javascript:alert(1)' }));
    expect(errorOf(badLink)?.fields).toHaveProperty('link');

    const noAudience = await send(token, { ...message({}), audience: { type: 'teachers' } });
    expect(noAudience.status).toBe(400);

    const twice = 'aaaaaaaaaaaaaaaaaaaaaaaa';
    const repeated = await send(token, message({ type: 'students', studentIds: [twice, twice] }));
    expect(repeated.status).toBe(400);

    const noPayload = await request(app)
      .post('/api/v1/admin/notifications')
      .set(bearer(token))
      .field('title', 'Holiday');
    expect(noPayload.status).toBe(400);
    const notJson = await request(app)
      .post('/api/v1/admin/notifications')
      .set(bearer(token))
      .field('payload', '{not json');
    expect(notJson.status).toBe(400);
  });

  it('is for the admin only, and is written to the audit log', async () => {
    const admin = await adminToken(app);
    const student = await createStudent({ name: 'Asha' });
    const token = await tokenOf(student.user);
    const body = message({ type: 'all' });

    expect((await send(token, body)).status).toBe(403);
    expect((await preview(token, { type: 'all' })).status).toBe(403);
    expect((await request(app).get('/api/v1/admin/notifications').set(bearer(token))).status).toBe(
      403,
    );
    expect((await request(app).get('/api/v1/admin/notifications')).status).toBe(401);
    expect((await request(app).get('/api/v1/me/notifications')).status).toBe(401);
    expect(await NotificationModel.countDocuments()).toBe(0);

    const notification = await sent(admin, body);
    const entry = await AuditLogModel.findOne({ action: 'notification.sent' }).lean();
    expect(entry).toMatchObject({ entity: 'notification', entityId: notification.id });
    expect(entry?.summary).toBe('Sent "Holiday on Friday" to Everyone (1 student).');
  });
});

// ---------- Email ----------

describe('also sending a message by email', () => {
  it('queues one email for each family, and sends none inside the request', async () => {
    const token = await adminToken(app);
    await createStudent({ name: 'Asha', email: 'asha@example.com', parentEmail: 'ma@example.com' });
    await createStudent({ name: 'Bela', parentEmail: 'bela-ma@example.com' });
    const noAddress = await createStudent({ name: 'Chitra' });

    const looked = await preview(token, { type: 'all' });
    expect((looked.body as Envelope<AudiencePreview>).data).toMatchObject({
      count: 3,
      withEmail: 2,
    });

    await sent(token, message({ type: 'all' }));
    expect(await JobModel.countDocuments()).toBe(0);

    const notification = await sent(token, message({ type: 'all' }, { sendEmail: true }));
    const jobs = await JobModel.find().sort({ 'payload.to': 1 }).lean();
    // Still waiting in the queue: the worker sends them after the request has answered.
    expect(jobs.map((job) => job.status)).toEqual(['queued', 'queued']);
    expect(jobs.map((job) => job.payload.to)).toEqual([
      ['asha@example.com', 'ma@example.com'],
      ['bela-ma@example.com'],
    ]);
    expect(String(jobs[0]?.payload.subject)).toContain('Holiday on Friday');
    expect(String(jobs[0]?.payload.text)).toContain('Hello Asha,');
    expect(String(jobs[0]?.payload.text)).toContain('Classes are back on Saturday.');

    const recipients = await request(app)
      .get(`/api/v1/admin/notifications/${notification.id}/recipients`)
      .set(bearer(token));
    expect(
      (recipients.body as Envelope<NotificationRecipient[]>).data?.map((row) => [
        row.name,
        row.emailStatus,
      ]),
    ).toEqual([
      ['Asha', 'queued'],
      ['Bela', 'queued'],
      ['Chitra', 'none'],
    ]);
    expect(
      (recipients.body as Envelope<NotificationRecipient[]>).data?.find(
        (row) => row.name === 'Chitra',
      )?.studentId,
    ).toBe(noAddress.id);
  });

  it('shows on the recipient whether the email went out', async () => {
    const token = await adminToken(app);
    await createStudent({ name: 'Asha', parentEmail: 'ma@example.com' });
    await createStudent({ name: 'Bela', parentEmail: 'bela-ma@example.com' });
    const notification = await sent(token, message({ type: 'all' }, { sendEmail: true }));

    // A mailer that delivers to one family and fails for the other.
    const mailer: Mailer = {
      send: (mail) =>
        mail.to.includes('ma@example.com')
          ? Promise.resolve()
          : Promise.reject(new Error('Mailbox unavailable')),
    };
    const worker = createWorker({ mailer });
    // The failing job is on its last attempt.
    await JobModel.updateOne(
      { 'payload.to': 'bela-ma@example.com' },
      { $set: { attempts: MAX_ATTEMPTS - 1 } },
    );
    expect(await worker.processNext()).toBe(true);
    expect(await worker.processNext()).toBe(true);

    const recipients = await request(app)
      .get(`/api/v1/admin/notifications/${notification.id}/recipients`)
      .set(bearer(token));
    expect(
      (recipients.body as Envelope<NotificationRecipient[]>).data?.map((row) => [
        row.name,
        row.emailStatus,
      ]),
    ).toEqual([
      ['Asha', 'sent'],
      ['Bela', 'failed'],
    ]);
  });
});

// ---------- The inbox ----------

describe('a person’s inbox', () => {
  it('lists their messages newest first, and can show only the unread ones', async () => {
    const admin = await adminToken(app);
    const asha = await createStudent({ name: 'Asha' });
    const token = await tokenOf(asha.user);
    await sent(admin, message({ type: 'all' }, { title: 'First' }));
    await sent(admin, message({ type: 'all' }, { title: 'Second', link: 'https://example.com/a' }));
    await sent(admin, message({ type: 'all' }, { title: 'Third' }));

    const all = await inboxOf(token);
    expect(all.map((item) => item.title)).toEqual(['Third', 'Second', 'First']);
    expect(all[1]?.link).toBe('https://example.com/a');
    expect(await unreadOf(token)).toBe(3);

    const second = all[1]?.id ?? '';
    const read = await request(app)
      .post(`/api/v1/me/notifications/${second}/read`)
      .set(bearer(token));
    expect(read.status).toBe(200);
    const readAt = (read.body as Envelope<InboxItemView>).data?.readAt;
    expect(readAt).toEqual(expect.any(String));
    expect(await unreadOf(token)).toBe(2);

    // Reading it again keeps the first time.
    const again = await request(app)
      .post(`/api/v1/me/notifications/${second}/read`)
      .set(bearer(token));
    expect((again.body as Envelope<InboxItemView>).data?.readAt).toBe(readAt);

    expect((await inboxOf(token, '?unread=true')).map((item) => item.title)).toEqual([
      'Third',
      'First',
    ]);

    const paged = await request(app)
      .get('/api/v1/me/notifications?page=2&limit=2')
      .set(bearer(token));
    expect((paged.body as Envelope<InboxItemView[]>).data?.map((item) => item.title)).toEqual([
      'First',
    ]);
    expect((paged.body as Envelope).meta).toEqual({ page: 2, limit: 2, total: 3 });

    const allRead = await request(app).post('/api/v1/me/notifications/read-all').set(bearer(token));
    expect((allRead.body as Envelope<UnreadCount>).data).toEqual({ unread: 0 });
    expect(await unreadOf(token)).toBe(0);
    expect(await inboxOf(token, '?unread=true')).toEqual([]);
  });

  it('cannot be read or marked by anyone else', async () => {
    const admin = await adminToken(app);
    const asha = await createStudent({ name: 'Asha' });
    const bela = await createStudent({ name: 'Bela' });
    await sent(admin, message({ type: 'student', studentId: asha.id }));
    const ashaToken = await tokenOf(asha.user);
    const belaToken = await tokenOf(bela.user);
    const item = (await inboxOf(ashaToken))[0];

    expect(await inboxOf(belaToken)).toEqual([]);
    const stranger = await request(app)
      .post(`/api/v1/me/notifications/${item?.id ?? ''}/read`)
      .set(bearer(belaToken));
    expect(stranger.status).toBe(404);
    expect(errorOf(stranger)?.code).toBe('NOTIFICATION_NOT_FOUND');

    // Bela marking everything read touches only Bela's own inbox.
    await request(app).post('/api/v1/me/notifications/read-all').set(bearer(belaToken));
    expect(await unreadOf(ashaToken)).toBe(1);
  });
});

// ---------- Sent history ----------

describe('the sent history', () => {
  it('counts how many have read each message, and names who has not', async () => {
    const admin = await adminToken(app);
    const asha = await createStudent({ name: 'Asha' });
    const bela = await createStudent({ name: 'Bela' });
    await createStudent({ name: 'Chitra' });
    const first = await sent(admin, message({ type: 'all' }, { title: 'First' }));
    const second = await sent(admin, message({ type: 'all' }, { title: 'Second' }));

    // Asha reads both, Bela reads the first.
    const ashaToken = await tokenOf(asha.user);
    await request(app).post('/api/v1/me/notifications/read-all').set(bearer(ashaToken));
    const belaToken = await tokenOf(bela.user);
    const belaFirst = (await inboxOf(belaToken)).find((item) => item.title === 'First');
    await request(app)
      .post(`/api/v1/me/notifications/${belaFirst?.id ?? ''}/read`)
      .set(bearer(belaToken));

    const list = await request(app).get('/api/v1/admin/notifications').set(bearer(admin));
    expect(
      (list.body as Envelope<SentNotification[]>).data?.map((item) => [
        item.title,
        item.readCount,
        item.recipientCount,
      ]),
    ).toEqual([
      ['Second', 1, 3],
      ['First', 2, 3],
    ]);
    expect((list.body as Envelope).meta).toEqual({ page: 1, limit: 20, total: 2 });

    const one = await request(app)
      .get(`/api/v1/admin/notifications/${first.id}`)
      .set(bearer(admin));
    expect((one.body as Envelope<SentNotification>).data).toMatchObject({
      id: first.id,
      readCount: 2,
    });

    const namesFor = async (id: string, query: string) => {
      const res = await request(app)
        .get(`/api/v1/admin/notifications/${id}/recipients${query}`)
        .set(bearer(admin));
      return (res.body as Envelope<NotificationRecipient[]>).data?.map((row) => row.name);
    };
    expect(await namesFor(second.id, '')).toEqual(['Asha', 'Bela', 'Chitra']);
    expect(await namesFor(second.id, '?read=unread')).toEqual(['Bela', 'Chitra']);
    expect(await namesFor(second.id, '?read=read')).toEqual(['Asha']);
    expect(await namesFor(first.id, '?read=unread')).toEqual(['Chitra']);

    const missing = await request(app)
      .get('/api/v1/admin/notifications/aaaaaaaaaaaaaaaaaaaaaaaa')
      .set(bearer(admin));
    expect(missing.status).toBe(404);
  });
});

// ---------- Photos ----------

describe('photos sent with a message', () => {
  it('are shown to the people it went to and to the admin, and to nobody else', async () => {
    const admin = await adminToken(app);
    const asha = await createStudent({ name: 'Asha' });
    const bela = await createStudent({ name: 'Bela' });
    const notification = await sent(admin, message({ type: 'student', studentId: asha.id }), [
      await photo(),
      await photo(),
    ]);
    expect(notification.images).toHaveLength(2);
    const image = notification.images[0];
    expect(image).toMatchObject({ width: 40, height: 30 });
    const address = `/api/v1${image?.url ?? ''}`;

    const ashaToken = await tokenOf(asha.user);
    expect((await inboxOf(ashaToken))[0]?.images).toEqual(notification.images);

    const mine = await request(app).get(address).set(bearer(ashaToken));
    expect(mine.status).toBe(200);
    expect(mine.headers['content-type']).toBe('image/webp');
    expect(mine.headers['cache-control']).toBe('private, no-cache');
    expect((await request(app).get(address).set(bearer(admin))).status).toBe(200);

    const stranger = await request(app)
      .get(address)
      .set(bearer(await tokenOf(bela.user)));
    expect(stranger.status).toBe(404);
    expect((await request(app).get(address)).status).toBe(401);

    // A real file name under another message's id is not found either.
    const otherMessage = await sent(admin, message({ type: 'all' }));
    const mixed = await request(app)
      .get(`/api/v1/files/notifications/${otherMessage.id}/${image?.key ?? ''}`)
      .set(bearer(admin));
    expect(mixed.status).toBe(404);
  });

  it('must be real images, and at most five', async () => {
    const admin = await adminToken(app);
    await createStudent();

    const fake = await send(admin, message({ type: 'all' }), [Buffer.from('not an image')]);
    expect(fake.status).toBe(400);
    expect(errorOf(fake)?.code).toBe('INVALID_IMAGE');

    const one = await photo();
    const many = await send(admin, message({ type: 'all' }), [one, one, one, one, one, one]);
    expect(many.status).toBe(400);
    expect(errorOf(many)?.code).toBe('UPLOAD_REJECTED');

    expect(await NotificationModel.countDocuments()).toBe(0);
  });
});

// ---------- Automatic notifications ----------

describe('automatic notifications', () => {
  const registration = (username: string) => ({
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
      email: 'anita@example.com',
    },
    address: {
      line1: '12 Model Town',
      area: 'Sector 17',
      city: 'Chandigarh',
      state: 'Chandigarh',
      pincode: '160017',
    },
    branchId,
    username,
    password: 'a-good-password-1',
    consent: true,
  });

  it('tell the teacher about a registration, and the student when it is approved', async () => {
    const admin = await adminToken(app);
    const res = await request(app).post('/api/v1/registrations').send(registration('meera1'));
    expect(res.status).toBe(201);
    const user = await UserModel.findOne({ username: 'meera1' }).lean();
    const student = await StudentModel.findOne({ userId: user?._id }).lean();
    const studentId = String(student?._id);

    const adminInbox = await inboxOf(admin);
    expect(adminInbox).toHaveLength(1);
    expect(adminInbox[0]).toMatchObject({
      kind: 'system',
      event: 'registration.received',
      title: 'New registration',
      link: `/admin/students/${studentId}`,
      readAt: null,
    });
    expect(adminInbox[0]?.body).toContain('Meera Sharma');
    expect(await unreadOf(admin)).toBe(1);

    const approved = await request(app)
      .post(`/api/v1/admin/registrations/${studentId}/approve`)
      .set(bearer(admin))
      .send({});
    expect(approved.status).toBe(200);

    const mine = await inboxOf((await signIn(app, 'meera1', 'a-good-password-1')).accessToken);
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      kind: 'system',
      event: 'registration.approved',
      title: 'Welcome to The Study Shack',
      link: '/student',
    });

    // Automatic messages are not part of the teacher's sent history.
    const history = await request(app).get('/api/v1/admin/notifications').set(bearer(admin));
    expect((history.body as Envelope<SentNotification[]>).data).toEqual([]);
  });

  it('tell the teacher about a message from the Contact us form', async () => {
    const admin = await adminToken(app);
    const res = await request(app).post('/api/v1/contact').send({
      name: 'Meera Gupta',
      phone: '98765 43210',
      email: 'meera@example.com',
      branchId: '',
      subject: 'Admission for class 9',
      message: 'Do you have seats for class 9 maths this term?',
      website: '',
    });
    expect(res.status).toBe(201);

    const inbox = await inboxOf(admin);
    expect(inbox).toHaveLength(1);
    expect(inbox[0]).toMatchObject({
      event: 'contact.received',
      title: 'New message',
      body: 'Meera Gupta wrote: Admission for class 9',
      link: '/admin/messages',
    });
  });

  it('tell a course’s students about new study material, when the teacher asks', async () => {
    const admin = await adminToken(app);
    const maths = await createCourse();
    const asha = await createStudent({ name: 'Asha' });
    const other = await createStudent({ name: 'Other' });
    await enroll(asha, maths.id);
    const add = (body: Record<string, unknown>) =>
      request(app)
        .post(`/api/v1/admin/courses/${maths.id}/materials`)
        .set(bearer(admin))
        .send(body);

    expect((await add({ title: 'Chapter 1 notes' })).status).toBe(201);
    expect(await InboxModel.countDocuments()).toBe(0);

    expect((await add({ title: 'Chapter 2 notes', notifyStudents: true })).status).toBe(201);
    const mine = await inboxOf(await tokenOf(asha.user));
    expect(mine).toHaveLength(1);
    expect(mine[0]).toMatchObject({
      event: 'material.created',
      title: 'New study material: Chapter 2 notes',
      link: `/student/materials/${maths.id}`,
    });
    expect(await inboxOf(await tokenOf(other.user))).toEqual([]);
  });
});
