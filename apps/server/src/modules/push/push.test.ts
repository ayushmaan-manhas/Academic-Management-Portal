import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { MAX_PUSH_DEVICES, type PushConfig, type PushMessage } from '@study-shack/shared';
import { createApp } from '../../app.js';
import { resetEnvCache } from '../../config/env.js';
import { JobModel } from '../../jobs/job.model.js';
import { JOB_TYPES } from '../../jobs/queue.js';
import { createWorker } from '../../jobs/worker.js';
import type { Mailer } from '../../lib/mail/mailer.js';
import {
  newVapidKeys,
  type PushOutcome,
  type Pusher,
  type PushTarget,
} from '../../lib/push/pusher.js';
import { withTransaction } from '../../lib/with-transaction.js';
import { bearer, createUser, signIn, type Envelope, type SignedIn } from '../../test/factories.js';
import { startTestDatabase, stopTestDatabase } from '../../test/mongo.js';
import { SessionModel } from '../auth/session.model.js';
import { InboxModel, NotificationModel } from '../notifications/notification.model.js';
import { notifyUser } from '../notifications/notification.service.js';
import { UserModel, type UserDocument } from '../users/user.model.js';
import { PushSubscriptionModel } from './push-subscription.model.js';
import { PUSH_FALLBACK_LINK } from './push.service.js';

let app: Express;

const VAPID = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'] as const;

function turnPushOn(): string {
  const keys = newVapidKeys();
  process.env.VAPID_PUBLIC_KEY = keys.publicKey;
  process.env.VAPID_PRIVATE_KEY = keys.privateKey;
  process.env.VAPID_SUBJECT = 'mailto:teacher@example.com';
  resetEnvCache();
  return keys.publicKey;
}

function turnPushOff(): void {
  for (const key of VAPID) delete process.env[key];
  resetEnvCache();
}

beforeAll(async () => {
  await startTestDatabase();
  await Promise.all([UserModel.init(), PushSubscriptionModel.init(), InboxModel.init()]);
  app = createApp();
});

afterAll(async () => {
  turnPushOff();
  await stopTestDatabase();
});

beforeEach(async () => {
  await Promise.all([
    UserModel.deleteMany({}),
    SessionModel.deleteMany({}),
    PushSubscriptionModel.deleteMany({}),
    NotificationModel.deleteMany({}),
    InboxModel.deleteMany({}),
    JobModel.deleteMany({}),
  ]);
  turnPushOn();
});

// ---------- Helpers ----------

// What a browser sends: an address at its push service, and two keys.
const device = (name: string) => ({
  endpoint: `https://fcm.googleapis.com/fcm/send/${name}`,
  keys: {
    p256dh: 'BPublicKeyOfTheBrowser_0123456789-abcdefghijklmnop',
    auth: 'authSecret_0123456789',
  },
});

async function student(name: string): Promise<{ user: UserDocument; login: SignedIn }> {
  const user = await createUser({ name });
  return { user, login: await signIn(app, user.username) };
}

const subscribe = (token: string, body: unknown) =>
  request(app)
    .put('/api/v1/push/subscription')
    .set(bearer(token))
    .send(body as object);

const tell = (user: UserDocument, link?: string) =>
  withTransaction((session) =>
    notifyUser(
      user,
      {
        event: 'fee.reminder',
        title: 'Fee reminder',
        body: 'Your fee for December is due on 10 Dec 2026.',
        ...(link ? { link } : {}),
      },
      session,
    ),
  );

// A stand-in for the push services that remembers what it was asked to send.
function createTestPusher(): Pusher & {
  sent: Array<{ target: PushTarget; message: PushMessage }>;
  answer: PushOutcome | Error;
} {
  const pusher = {
    sent: [] as Array<{ target: PushTarget; message: PushMessage }>,
    answer: 'sent' as PushOutcome | Error,
    send(target: PushTarget, message: PushMessage): Promise<PushOutcome> {
      if (pusher.answer instanceof Error) return Promise.reject(pusher.answer);
      pusher.sent.push({ target, message });
      return Promise.resolve(pusher.answer);
    },
  };
  return pusher;
}

const noMail: Mailer = { send: () => Promise.resolve() };

async function runQueue(pusher: Pusher): Promise<void> {
  const worker = createWorker({ mailer: noMail, pusher });
  while (await worker.processNext()) {
    // Keep going until the queue is empty.
  }
}

const pushJobs = () => JobModel.find({ type: JOB_TYPES.sendPush }).sort({ createdAt: 1 }).lean();

// ---------- Tests ----------

describe('the push key', () => {
  it('is only for someone who is signed in', async () => {
    const res = await request(app).get('/api/v1/push/key');
    expect(res.status).toBe(401);
  });

  it('gives the public key, and never the private one', async () => {
    const publicKey = turnPushOn();
    const { login } = await student('Riya Sharma');

    const res = await request(app).get('/api/v1/push/key').set(bearer(login.accessToken));

    expect(res.status).toBe(200);
    expect((res.body as Envelope<PushConfig>).data).toEqual({ publicKey });
    expect(JSON.stringify(res.body)).not.toContain(process.env.VAPID_PRIVATE_KEY);
  });

  it('is null when the server has no push keys', async () => {
    turnPushOff();
    const { login } = await student('Riya Sharma');

    const res = await request(app).get('/api/v1/push/key').set(bearer(login.accessToken));
    expect((res.body as Envelope<PushConfig>).data).toEqual({ publicKey: null });

    // And nothing can be subscribed.
    const refused = await subscribe(login.accessToken, device('phone'));
    expect(refused.status).toBe(409);
    expect((refused.body as Envelope).error?.code).toBe('PUSH_OFF');
  });
});

describe('subscribing a device', () => {
  it('needs a login', async () => {
    const res = await request(app).put('/api/v1/push/subscription').send(device('phone'));
    expect(res.status).toBe(401);
    expect(await PushSubscriptionModel.countDocuments()).toBe(0);
  });

  it('saves the device for the person in the token, with their login', async () => {
    const { user, login } = await student('Riya Sharma');

    const res = await subscribe(login.accessToken, {
      ...device('phone'),
      // An owner in the body is not looked at.
      userId: '000000000000000000000000',
    });

    expect(res.status).toBe(200);
    const saved = await PushSubscriptionModel.find().lean();
    expect(saved).toHaveLength(1);
    expect(String(saved[0]?.userId)).toBe(user.id);
    const session = await SessionModel.findOne({ userId: user._id }).lean();
    expect(saved[0]?.familyId).toBe(session?.familyId);
  });

  it('greets a device when notifications are turned on, and not when the browser checks in', async () => {
    const { login } = await student('Riya Sharma');

    await subscribe(login.accessToken, { ...device('phone'), greet: true });
    await subscribe(login.accessToken, device('phone'));

    expect(await PushSubscriptionModel.countDocuments()).toBe(1);
    const jobs = await pushJobs();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.payload).toMatchObject({
      endpoint: device('phone').endpoint,
      message: { title: 'Notifications are on' },
    });
  });

  it('moves a browser to the person who signed in on it last', async () => {
    const riya = await student('Riya Sharma');
    const kabir = await student('Kabir Kapoor');

    await subscribe(riya.login.accessToken, device('shared-tablet'));
    await subscribe(kabir.login.accessToken, device('shared-tablet'));

    const saved = await PushSubscriptionModel.find().lean();
    expect(saved).toHaveLength(1);
    expect(String(saved[0]?.userId)).toBe(kabir.user.id);
  });

  it('refuses an address that is not a known push service', async () => {
    const { login } = await student('Riya Sharma');
    const keys = device('x').keys;

    for (const endpoint of [
      'https://example.com/push/abc',
      'http://fcm.googleapis.com/fcm/send/abc',
      'https://fcm.googleapis.com:8443/fcm/send/abc',
      'https://fcm.googleapis.com@127.0.0.1/abc',
      'https://127.0.0.1/abc',
      'https://fcm.googleapis.com.example.com/abc',
      'not an address',
    ]) {
      const res = await subscribe(login.accessToken, { endpoint, keys });
      expect(res.status, endpoint).toBe(400);
    }
    expect(await PushSubscriptionModel.countDocuments()).toBe(0);

    // The other browsers' services are fine.
    for (const endpoint of [
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://web.push.apple.com/abc',
      'https://wns2-pn1p.notify.windows.com/w/?token=abc',
    ]) {
      const res = await subscribe(login.accessToken, { endpoint, keys });
      expect(res.status, endpoint).toBe(200);
    }
  });

  it('keeps the newest devices when someone has too many', async () => {
    const { login } = await student('Riya Sharma');

    for (let index = 0; index <= MAX_PUSH_DEVICES; index += 1) {
      const res = await subscribe(login.accessToken, device(`device-${index}`));
      expect(res.status).toBe(200);
    }

    const saved = await PushSubscriptionModel.find().lean();
    expect(saved).toHaveLength(MAX_PUSH_DEVICES);
    expect(saved.map((doc) => doc.endpoint)).not.toContain(device('device-0').endpoint);
  });
});

describe('removing a device', () => {
  it('removes your own, and leaves another person’s alone', async () => {
    const riya = await student('Riya Sharma');
    const kabir = await student('Kabir Kapoor');
    await subscribe(riya.login.accessToken, device('riya-phone'));
    await subscribe(kabir.login.accessToken, device('kabir-phone'));

    const notMine = await request(app)
      .delete('/api/v1/push/subscription')
      .set(bearer(riya.login.accessToken))
      .send({ endpoint: device('kabir-phone').endpoint });
    expect(notMine.status).toBe(200);
    expect(await PushSubscriptionModel.countDocuments()).toBe(2);

    const mine = await request(app)
      .delete('/api/v1/push/subscription')
      .set(bearer(riya.login.accessToken))
      .send({ endpoint: device('riya-phone').endpoint });
    expect(mine.status).toBe(200);
    const left = await PushSubscriptionModel.find().lean();
    expect(left.map((doc) => doc.endpoint)).toEqual([device('kabir-phone').endpoint]);
  });

  it('happens when the device signs out', async () => {
    const { login } = await student('Riya Sharma');
    await subscribe(login.accessToken, device('phone'));

    await request(app).post('/api/v1/auth/logout').set('Cookie', login.cookie);

    expect(await PushSubscriptionModel.countDocuments()).toBe(0);
  });
});

describe('sending a push with a notification', () => {
  it('queues one for a person with a device, and none for a person without', async () => {
    const riya = await student('Riya Sharma');
    const kabir = await student('Kabir Kapoor');
    await subscribe(riya.login.accessToken, device('riya-phone'));
    await JobModel.deleteMany({});

    await tell(riya.user, '/student/fees/abc');
    await tell(kabir.user, '/student/fees/def');

    const jobs = await pushJobs();
    expect(jobs).toHaveLength(1);
    const inbox = await InboxModel.findOne({ userId: riya.user._id }).lean();
    expect(jobs[0]?.payload).toEqual({
      userId: riya.user.id,
      message: {
        title: 'Fee reminder',
        body: 'Your fee for December is due on 10 Dec 2026.',
        link: '/student/fees/abc',
        tag: String(inbox?._id),
      },
    });
  });

  it('reaches every device of the person, and forgets the text afterwards', async () => {
    const { user, login } = await student('Riya Sharma');
    await subscribe(login.accessToken, device('phone'));
    await subscribe(login.accessToken, device('laptop'));
    await JobModel.deleteMany({});
    const pusher = createTestPusher();

    await tell(user, '/student/fees/abc');
    await runQueue(pusher);

    expect(pusher.sent.map((push) => push.target.endpoint).sort()).toEqual(
      [device('laptop').endpoint, device('phone').endpoint].sort(),
    );
    expect(pusher.sent[0]?.message).toMatchObject({
      title: 'Fee reminder',
      link: '/student/fees/abc',
    });
    const job = await JobModel.findOne({ type: JOB_TYPES.sendPush }).lean();
    expect(job).toMatchObject({ status: 'done', payload: { userId: user.id } });
  });

  it('opens the inbox for a message with no place in the app, or with an outside link', async () => {
    const { user, login } = await student('Riya Sharma');
    await subscribe(login.accessToken, device('phone'));
    await JobModel.deleteMany({});

    await tell(user);
    await tell(user, 'https://example.com/results');
    await tell(user, '//example.com/results');

    const links = (await pushJobs()).map(
      (job) => (job.payload as { message: PushMessage }).message.link,
    );
    expect(links).toEqual([PUSH_FALLBACK_LINK, PUSH_FALLBACK_LINK, PUSH_FALLBACK_LINK]);
  });

  it('queues nothing when push is off', async () => {
    const { user, login } = await student('Riya Sharma');
    await subscribe(login.accessToken, device('phone'));
    await JobModel.deleteMany({});
    turnPushOff();

    await tell(user, '/student/fees/abc');

    expect(await pushJobs()).toHaveLength(0);
    // The message itself is still in the inbox.
    expect(await InboxModel.countDocuments({ userId: user._id })).toBe(1);
  });

  it('deletes a device the push service no longer knows', async () => {
    const { user, login } = await student('Riya Sharma');
    await subscribe(login.accessToken, device('old-phone'));
    await JobModel.deleteMany({});
    const pusher = createTestPusher();
    pusher.answer = 'gone';

    await tell(user);
    await runQueue(pusher);

    expect(await PushSubscriptionModel.countDocuments()).toBe(0);
    expect(await JobModel.findOne({ type: JOB_TYPES.sendPush }).lean()).toMatchObject({
      status: 'done',
    });
  });

  it('sends nothing to a device whose login has ended, and forgets the device', async () => {
    const { user, login } = await student('Riya Sharma');
    await subscribe(login.accessToken, device('lost-phone'));
    await JobModel.deleteMany({});
    // The login is ended from elsewhere: "sign out this device", a new password, a disabled account.
    await SessionModel.updateMany({ userId: user._id }, { revokedAt: new Date() });
    const pusher = createTestPusher();

    await tell(user, '/student/fees/abc');
    await runQueue(pusher);

    expect(pusher.sent).toHaveLength(0);
    expect(await PushSubscriptionModel.countDocuments()).toBe(0);
  });

  it('tries again later when the push service is down', async () => {
    const { user, login } = await student('Riya Sharma');
    await subscribe(login.accessToken, device('phone'));
    await JobModel.deleteMany({});
    const pusher = createTestPusher();
    pusher.answer = new Error('The push service did not take the message (503).');

    await tell(user);
    await runQueue(pusher);

    const job = await JobModel.findOne({ type: JOB_TYPES.sendPush }).lean();
    expect(job).toMatchObject({ status: 'queued', attempts: 1 });
    expect(job?.runAt.getTime()).toBeGreaterThan(Date.now());
    // The device stays: the fault was not its own.
    expect(await PushSubscriptionModel.countDocuments()).toBe(1);
  });
});
