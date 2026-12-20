import { logger } from '../lib/logger.js';
import { mailMessageSchema, type Mailer } from '../lib/mail/mailer.js';
import type { Pusher } from '../lib/push/pusher.js';
import { InboxModel } from '../modules/notifications/notification.model.js';
import { JobModel, type JobDocument } from './job.model.js';
import { sendQueuedPush } from '../modules/push/push.service.js';
import { JOB_TYPES, pushJobSchema } from './queue.js';

export const MAX_ATTEMPTS = 5;
// How long one job may run before another worker is allowed to take it over.
const LOCK_MS = 60_000;

// Wait longer after each failure: 30 s, 1 min, 2 min, 4 min. This is "backoff".
// A mail server that is down gets time to recover instead of being hammered.
export function retryDelayMs(attempts: number): number {
  return 30_000 * 2 ** (attempts - 1);
}

interface WorkerOptions {
  mailer: Mailer;
  // Sends push notifications. Without one (no push keys in .env) push jobs end at once.
  pusher?: Pusher | null;
  // How often to look for work when the queue is empty.
  pollMs?: number;
}

export interface Worker {
  // Runs one job if one is due. Returns false when there was nothing to do.
  processNext(now?: Date): Promise<boolean>;
  start(): void;
  stop(): Promise<void>;
}

export function createWorker({ mailer, pusher = null, pollMs = 2_000 }: WorkerOptions): Worker {
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;
  let stopped = true;

  async function handle(job: JobDocument): Promise<void> {
    if (job.type === JOB_TYPES.sendEmail) {
      await mailer.send(mailMessageSchema.parse(job.payload));
      return;
    }
    if (job.type === JOB_TYPES.sendPush) {
      if (pusher) await sendQueuedPush(pushJobSchema.parse(job.payload), pusher);
      return;
    }
    throw new Error(`No handler for job type "${job.type}"`);
  }

  async function processNext(now: Date = new Date()): Promise<boolean> {
    // Claim one job in a single atomic step, so two workers can never take the same one.
    // A job is due when it is queued and its time has come, or when it is marked
    // running but its lock ran out (the worker that had it crashed).
    const job = await JobModel.findOneAndUpdate(
      {
        $or: [
          { status: 'queued', runAt: { $lte: now } },
          { status: 'running', lockedUntil: { $lte: now } },
        ],
      },
      {
        $set: { status: 'running', lockedUntil: new Date(now.getTime() + LOCK_MS) },
        $inc: { attempts: 1 },
      },
      { sort: { runAt: 1 }, returnDocument: 'after' },
    );
    if (!job) return false;

    try {
      await handle(job);
      job.status = 'done';
      job.finishedAt = new Date();
      job.lockedUntil = null;
      job.lastError = null;
      // An email's body can hold a one-time link. Once it is sent, keep only who and what.
      if (job.type === JOB_TYPES.sendEmail) {
        job.payload = { to: job.payload.to, subject: job.payload.subject };
      }
      // A sent push has no more use for its text or the device's address.
      if (job.type === JOB_TYPES.sendPush) {
        job.payload = { userId: job.payload.userId };
      }
      await job.save();
      if (job.inboxId) {
        await InboxModel.updateOne({ _id: job.inboxId }, { $set: { emailStatus: 'sent' } });
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : String(err);
      const givingUp = job.attempts >= MAX_ATTEMPTS;
      job.status = givingUp ? 'failed' : 'queued';
      job.lockedUntil = null;
      job.lastError = reason.slice(0, 1_000);
      if (!givingUp) job.runAt = new Date(now.getTime() + retryDelayMs(job.attempts));
      await job.save();
      if (givingUp && job.inboxId) {
        await InboxModel.updateOne({ _id: job.inboxId }, { $set: { emailStatus: 'failed' } });
      }
      logger.warn(
        { jobId: job.id, type: job.type, attempts: job.attempts, reason },
        givingUp ? 'Job failed for the last time' : 'Job failed and will be retried',
      );
    }
    return true;
  }

  async function drain(): Promise<void> {
    try {
      // Keep going while there is work, then sleep until the next poll.
      while (!stopped && (await processNext())) {
        // processNext did the work.
      }
    } catch (err) {
      logger.error({ err }, 'The job worker could not reach the queue');
    }
  }

  function schedule(): void {
    if (stopped) return;
    timer = setTimeout(() => {
      running = drain().finally(() => {
        running = undefined;
        schedule();
      });
    }, pollMs);
  }

  return {
    processNext,
    start() {
      if (!stopped) return;
      stopped = false;
      schedule();
    },
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
    },
  };
}
