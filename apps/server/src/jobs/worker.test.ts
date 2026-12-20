import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Mailer, MailMessage } from '../lib/mail/mailer.js';
import { startTestDatabase, stopTestDatabase } from '../test/mongo.js';
import { JobModel } from './job.model.js';
import { enqueueEmail } from './queue.js';
import { createWorker, MAX_ATTEMPTS, retryDelayMs } from './worker.js';

const message: MailMessage = {
  to: ['parent@example.com'],
  subject: 'Reset your Study Shack password',
  html: '<p>Use this link: https://example.com/reset/secret-token</p>',
  text: 'Use this link: https://example.com/reset/secret-token',
};

// A stand-in mailer that remembers what it was asked to send, and can be told to fail.
function createTestMailer(): Mailer & { sent: MailMessage[]; failWith: string | null } {
  const mailer = {
    sent: [] as MailMessage[],
    failWith: null as string | null,
    send(mail: MailMessage): Promise<void> {
      if (mailer.failWith) return Promise.reject(new Error(mailer.failWith));
      mailer.sent.push(mail);
      return Promise.resolve();
    },
  };
  return mailer;
}

beforeAll(async () => {
  await startTestDatabase();
});

afterAll(async () => {
  await stopTestDatabase();
});

beforeEach(async () => {
  await JobModel.deleteMany({});
});

describe('the email queue worker', () => {
  it('sends a queued email, marks the job done, and drops the body afterwards', async () => {
    const mailer = createTestMailer();
    const worker = createWorker({ mailer });
    await enqueueEmail(message);

    expect(await worker.processNext()).toBe(true);
    expect(mailer.sent).toEqual([message]);

    const job = await JobModel.findOne().lean();
    expect(job).toMatchObject({ status: 'done', attempts: 1, lockedUntil: null });
    expect(job?.finishedAt).toBeInstanceOf(Date);
    // The body held a one-time link, so only who and what are kept.
    expect(job?.payload).toEqual({ to: message.to, subject: message.subject });

    // Nothing left to do.
    expect(await worker.processNext()).toBe(false);
  });

  it('refuses to queue an email with no recipient or a bad address', async () => {
    await expect(enqueueEmail({ ...message, to: [] })).rejects.toThrow();
    await expect(enqueueEmail({ ...message, to: ['not-an-email'] })).rejects.toThrow();
    expect(await JobModel.countDocuments()).toBe(0);
  });

  it('puts a failed job back in the queue for later, waiting longer each time', async () => {
    const mailer = createTestMailer();
    mailer.failWith = 'Connection refused';
    const worker = createWorker({ mailer });
    await enqueueEmail(message);
    const start = new Date();

    await worker.processNext(start);
    const afterFirst = await JobModel.findOne().lean();
    expect(afterFirst).toMatchObject({
      status: 'queued',
      attempts: 1,
      lastError: 'Connection refused',
    });
    expect(afterFirst?.runAt.getTime()).toBe(start.getTime() + 30_000);

    // It is not due yet, so the worker leaves it alone.
    expect(await worker.processNext(new Date(start.getTime() + 10_000))).toBe(false);

    const secondTry = new Date(start.getTime() + 31_000);
    await worker.processNext(secondTry);
    const afterSecond = await JobModel.findOne().lean();
    expect(afterSecond?.attempts).toBe(2);
    expect(afterSecond?.runAt.getTime()).toBe(secondTry.getTime() + 60_000);

    expect([1, 2, 3, 4].map(retryDelayMs)).toEqual([30_000, 60_000, 120_000, 240_000]);
  });

  it('succeeds on a retry once the mail server is back', async () => {
    const mailer = createTestMailer();
    mailer.failWith = 'Connection refused';
    const worker = createWorker({ mailer });
    await enqueueEmail(message);
    const start = new Date();
    await worker.processNext(start);

    mailer.failWith = null;
    await worker.processNext(new Date(start.getTime() + 31_000));

    expect(mailer.sent).toHaveLength(1);
    expect(await JobModel.findOne().lean()).toMatchObject({
      status: 'done',
      attempts: 2,
      lastError: null,
    });
  });

  it(`gives up after ${MAX_ATTEMPTS} attempts and keeps the job for inspection`, async () => {
    const mailer = createTestMailer();
    mailer.failWith = 'Mailbox unavailable';
    const worker = createWorker({ mailer });
    await enqueueEmail(message);

    let now = new Date();
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      expect(await worker.processNext(now)).toBe(true);
      now = new Date(now.getTime() + 10 * 60_000);
    }

    const job = await JobModel.findOne().lean();
    expect(job).toMatchObject({
      status: 'failed',
      attempts: MAX_ATTEMPTS,
      lastError: 'Mailbox unavailable',
    });
    // A failed job keeps its body, so the email can still be read.
    expect(job?.payload).toMatchObject({ html: message.html });
    expect(await worker.processNext(new Date(now.getTime() + 60 * 60_000))).toBe(false);
  });

  it('takes over a job whose worker died while running it', async () => {
    const mailer = createTestMailer();
    const worker = createWorker({ mailer });
    await enqueueEmail(message);
    // Another worker claimed it, then crashed: still "running", with a lock that has run out.
    await JobModel.updateOne(
      {},
      { status: 'running', attempts: 1, lockedUntil: new Date(Date.now() - 1_000) },
    );

    expect(await worker.processNext()).toBe(true);
    expect(mailer.sent).toHaveLength(1);
    expect(await JobModel.findOne().lean()).toMatchObject({ status: 'done', attempts: 2 });
  });

  it('leaves alone a job another worker is still running', async () => {
    const worker = createWorker({ mailer: createTestMailer() });
    await enqueueEmail(message);
    await JobModel.updateOne(
      {},
      { status: 'running', attempts: 1, lockedUntil: new Date(Date.now() + 30_000) },
    );

    expect(await worker.processNext()).toBe(false);
  });

  it('never hands the same job to two workers', async () => {
    const mailer = createTestMailer();
    const first = createWorker({ mailer });
    const second = createWorker({ mailer });
    await enqueueEmail(message);

    const results = await Promise.all([first.processNext(), second.processNext()]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(mailer.sent).toHaveLength(1);
  });
});
