import { model, Schema, type HydratedDocument, type Types } from 'mongoose';

export const JOB_STATUSES = ['queued', 'running', 'done', 'failed'] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

// A piece of background work, such as sending one email. Requests add jobs here and
// answer straight away; the worker (worker.ts) picks them up a moment later.
export interface Job {
  type: string;
  payload: Record<string, unknown>;
  // For an email that belongs to a notification: the recipient's inbox item, which is
  // told how the email went ("sent" or "failed").
  inboxId?: Types.ObjectId | null;
  status: JobStatus;
  // How many times the worker has started this job.
  attempts: number;
  // Do not start before this time. Retries push it into the future.
  runAt: Date;
  // While a worker runs the job it holds this lock. If the worker dies, the lock
  // runs out and the job is picked up again.
  lockedUntil?: Date | null;
  lastError?: string | null;
  finishedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const jobSchema = new Schema<Job>(
  {
    type: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    inboxId: { type: Schema.Types.ObjectId, default: null },
    status: { type: String, enum: JOB_STATUSES, required: true, default: 'queued' },
    attempts: { type: Number, default: 0 },
    runAt: { type: Date, required: true, default: () => new Date() },
    lockedUntil: { type: Date, default: null },
    lastError: { type: String, default: null },
    // Finished jobs are deleted after 30 days. Failed jobs have no finishedAt, so they stay
    // until someone looks at them.
    finishedAt: { type: Date, default: null, index: { expireAfterSeconds: 30 * 24 * 60 * 60 } },
  },
  { timestamps: true, minimize: false },
);

// The worker's "what is next?" query uses this.
jobSchema.index({ status: 1, runAt: 1 });

export type JobDocument = HydratedDocument<Job>;
export const JobModel = model<Job>('Job', jobSchema);
