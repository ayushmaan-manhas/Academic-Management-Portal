import { createServer, type Server as HttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Express } from 'express';
import { io, type Socket } from 'socket.io-client';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  CountsUpdate,
  FeeDueChange,
  InboxItem,
  ServerToClientEvents,
} from '@study-shack/shared';
import { createApp } from '../app.js';
import { JobModel } from '../jobs/job.model.js';
import { signAccessToken } from '../lib/access-token.js';
import { istDateOf } from '../lib/dates.js';
import { FeeDueModel } from '../modules/fees/fee-due.model.js';
import { PaymentModel } from '../modules/fees/payment.model.js';
import { InboxModel, NotificationModel } from '../modules/notifications/notification.model.js';
import { StudentModel } from '../modules/students/student.model.js';
import { UserModel, type UserDocument } from '../modules/users/user.model.js';
import { bearer, createBranch, createUser, signIn } from '../test/factories.js';
import { startTestDatabase, stopTestDatabase } from '../test/mongo.js';
import { attachRealtime, type Realtime } from './socket-server.js';

// These tests run the real thing: an HTTP server on a free port with Socket.io attached,
// and the same client library the website uses.

type ClientSocket = Socket<ServerToClientEvents>;

let app: Express;
let server: HttpServer;
let live: Realtime;
let url: string;
let branchId: string;
const sockets: ClientSocket[] = [];

beforeAll(async () => {
  await startTestDatabase();
  await Promise.all([UserModel.init(), StudentModel.init()]);
  app = createApp();
  server = createServer(app);
  live = attachRealtime(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(async () => {
  await live.close();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await stopTestDatabase();
});

beforeEach(async () => {
  await Promise.all([
    UserModel.deleteMany({}),
    StudentModel.deleteMany({}),
    NotificationModel.deleteMany({}),
    InboxModel.deleteMany({}),
    JobModel.deleteMany({}),
    FeeDueModel.deleteMany({}),
    PaymentModel.deleteMany({}),
  ]);
  branchId = (await createBranch()).id;
});

afterEach(() => {
  for (const socket of sockets.splice(0)) socket.disconnect();
});

// ---------- Helpers ----------

function open(token: string | null): ClientSocket {
  const socket: ClientSocket = io(url, {
    auth: token === null ? {} : { token },
    transports: ['websocket'],
    reconnection: false,
  });
  sockets.push(socket);
  return socket;
}

// Opens a connection and waits until the server has let it in.
function connect(token: string): Promise<ClientSocket> {
  const socket = open(token);
  return new Promise((resolve, reject) => {
    socket.once('connect', () => resolve(socket));
    socket.once('connect_error', reject);
  });
}

// Why the server turned a connection away.
function refusal(token: string | null): Promise<string> {
  const socket = open(token);
  return new Promise((resolve, reject) => {
    socket.once('connect', () => reject(new Error('The connection was let in.')));
    socket.once('connect_error', (error) => resolve(error.message));
  });
}

// Everything a connection hears, in order, with a way to wait for the next of a kind.
function listen(socket: ClientSocket) {
  const items: InboxItem[] = [];
  const counts: CountsUpdate[] = [];
  const fees: FeeDueChange[] = [];
  socket.on('notification:new', (item) => items.push(item));
  socket.on('counts:update', (update) => counts.push(update));
  socket.on('payment:updated', (change) => fees.push(change));
  return { items, counts, fees };
}

const until = async (check: () => boolean, what: string): Promise<void> => {
  const deadline = Date.now() + 4_000;
  while (!check()) {
    if (Date.now() > deadline) throw new Error(`Timed out waiting for ${what}.`);
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
};

// Long enough for an event that should not come to have come.
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 150));

async function createStudent(name: string): Promise<{ id: string; user: UserDocument }> {
  const user = await createUser({ name });
  const student = await StudentModel.create({
    userId: user._id,
    branchId,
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
  return { id: student.id, user };
}

const sendTo = (token: string, studentId: string) =>
  request(app)
    .post('/api/v1/admin/notifications')
    .set(bearer(token))
    .field(
      'payload',
      JSON.stringify({
        title: 'Holiday on Friday',
        body: 'The academy is closed on Friday.',
        sendEmail: false,
        audience: { type: 'student', studentId },
      }),
    );

// ---------- Tests ----------

describe('the live connection', () => {
  it('is refused without a token that the API would accept', async () => {
    expect(await refusal(null)).toBe('UNAUTHENTICATED');
    expect(await refusal('not-a-token')).toBe('UNAUTHENTICATED');

    const disabled = await createUser({ status: 'disabled' });
    const token = await signAccessToken({
      userId: disabled.id,
      role: 'student',
      familyId: 'family',
    });
    expect(await refusal(token)).toBe('UNAUTHENTICATED');
  });

  it('brings a new message to the person it is for, on every tab, and to nobody else', async () => {
    const admin = await signIn(app, (await createUser({ role: 'admin' })).username);
    const asha = await createStudent('Asha');
    const bela = await createStudent('Bela');
    const ashaToken = (await signIn(app, asha.user.username)).accessToken;
    const belaToken = (await signIn(app, bela.user.username)).accessToken;

    const tabOne = listen(await connect(ashaToken));
    const tabTwo = listen(await connect(ashaToken));
    const other = listen(await connect(belaToken));
    const teacher = listen(await connect(admin.accessToken));

    expect((await sendTo(admin.accessToken, asha.id)).status).toBe(201);
    await until(() => tabOne.items.length === 1 && tabTwo.items.length === 1, 'the message');
    expect(tabOne.items[0]).toMatchObject({
      title: 'Holiday on Friday',
      kind: 'announcement',
      readAt: null,
    });

    await settle();
    expect(other.items).toEqual([]);
    expect(teacher.items).toEqual([]);

    // Reading it on one tab corrects the number on the other.
    const read = await request(app)
      .post(`/api/v1/me/notifications/${tabOne.items[0]?.id ?? ''}/read`)
      .set(bearer(ashaToken));
    expect(read.status).toBe(200);
    await until(() => tabTwo.counts.length === 1, 'the unread count');
    expect(tabTwo.counts[0]).toEqual({ unread: 0 });
    expect(other.counts).toEqual([]);
  });

  it('tells the admin about a registration, with the number now waiting', async () => {
    const admin = await signIn(app, (await createUser({ role: 'admin' })).username);
    const student = await createStudent('Asha');
    const teacher = listen(await connect(admin.accessToken));
    const bystander = listen(await connect((await signIn(app, student.user.username)).accessToken));

    const res = await request(app)
      .post('/api/v1/registrations')
      .send({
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
        username: 'meera1',
        password: 'a-good-password-1',
        consent: true,
      });
    expect(res.status).toBe(201);

    await until(() => teacher.items.length === 1 && teacher.counts.length === 1, 'the news');
    expect(teacher.items[0]).toMatchObject({
      event: 'registration.received',
      title: 'New registration',
    });
    expect(teacher.counts[0]).toEqual({
      queues: { registrations: 1, appointments: 0, messages: 0, payments: 0 },
    });

    await settle();
    expect(bystander.items).toEqual([]);
    expect(bystander.counts).toEqual([]);
  });

  it("moves the student's pay screen when the teacher verifies their payment", async () => {
    const admin = await signIn(app, (await createUser({ role: 'admin' })).username);
    const asha = await createStudent('Asha');
    const bela = await createStudent('Bela');
    const ashaToken = (await signIn(app, asha.user.username)).accessToken;
    const due = await FeeDueModel.create({
      studentId: asha.id,
      userId: asha.user._id,
      branchId,
      feeType: 'monthly',
      period: '2026-12',
      month: '2026-12',
      label: 'Monthly fee for December 2026',
      amount: 150000,
      dueDate: '2026-12-10',
      upi: { id: 'studyshack@okhdfcbank', payeeName: 'The Study Shack' },
      status: 'pending',
      countsForMonth: true,
    });

    const payScreen = listen(await connect(ashaToken));
    const teacher = listen(await connect(admin.accessToken));
    const other = listen(await connect((await signIn(app, bela.user.username)).accessToken));

    // The student reports the payment: the teacher's queue hears of it at once.
    const submitted = await request(app)
      .post(`/api/v1/me/fee-dues/${due.id}/payments`)
      .set(bearer(ashaToken))
      .field('transactionId', '412345678901')
      .field('paidOn', istDateOf(new Date()));
    expect(submitted.status).toBe(201);
    await until(() => teacher.fees.length === 1 && teacher.counts.length === 1, 'the payment');
    expect(teacher.fees[0]).toEqual({ dueId: due.id, status: 'submitted' });
    expect(teacher.counts[0]?.queues?.payments).toBe(1);
    expect(teacher.items[0]?.event).toBe('payment.submitted');

    // The teacher verifies it: the student's screen hears "paid" with no refresh.
    const payment = await PaymentModel.findOne({ feeDueId: due._id }).lean();
    const verified = await request(app)
      .post(`/api/v1/admin/payments/${String(payment?._id)}/verify`)
      .set(bearer(admin.accessToken));
    expect(verified.status).toBe(200);
    await until(() => payScreen.fees.some((change) => change.status === 'paid'), 'the news');
    expect(payScreen.fees.at(-1)).toEqual({ dueId: due.id, status: 'paid' });
    expect(payScreen.items[0]?.event).toBe('payment.verified');
    await until(() => teacher.counts.at(-1)?.queues?.payments === 0, 'the empty queue');

    await settle();
    expect(other.fees).toEqual([]);
    expect(other.items).toEqual([]);
  });

  it('is closed when the account is disabled, and cannot be opened again', async () => {
    const admin = await signIn(app, (await createUser({ role: 'admin' })).username);
    const asha = await createStudent('Asha');
    const token = (await signIn(app, asha.user.username)).accessToken;
    const socket = await connect(token);
    const closed = new Promise<string>((resolve) => socket.once('disconnect', resolve));

    const res = await request(app)
      .post(`/api/v1/admin/students/${asha.id}/disable`)
      .set(bearer(admin.accessToken));
    expect(res.status).toBe(200);

    // "io server disconnect" is Socket.io's name for "the server closed this".
    expect(await closed).toBe('io server disconnect');
    expect(await refusal(token)).toBe('UNAUTHENTICATED');
  });

  it('ends when the token that opened it runs out', async () => {
    const user = await createUser();
    // A token with two seconds left.
    const token = await signAccessToken(
      { userId: user.id, role: 'student', familyId: 'family' },
      { expiresInSeconds: 2 },
    );
    const socket = await connect(token);
    const reason = await new Promise<string>((resolve) => socket.once('disconnect', resolve));
    expect(reason).toBe('io server disconnect');
  });
});
