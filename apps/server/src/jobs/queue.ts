import type { ClientSession } from 'mongoose';
import { z } from 'zod';
import { mailMessageSchema, type MailMessage } from '../lib/mail/mailer.js';
import { JobModel } from './job.model.js';

export const JOB_TYPES = {
  sendEmail: 'email.send',
  sendPush: 'push.send',
} as const;

// Adds an email to the queue. Requests never send email themselves: SMTP can take
// seconds or fail, and a person should not wait on it or lose their action because of it.
// Pass the transaction's `session` so the email is queued only if the rest is saved.
// `inboxId` ties the email to a notification's inbox item (see job.model.ts).
export async function enqueueEmail(
  message: MailMessage,
  session?: ClientSession,
  options: { inboxId?: string } = {},
): Promise<void> {
  const payload = mailMessageSchema.parse(message);
  await JobModel.create(
    [{ type: JOB_TYPES.sendEmail, payload, inboxId: options.inboxId ?? null }],
    session ? { session } : {},
  );
}

// One push notification for one person. The push job's payload has exactly this shape.
export const pushJobSchema = z.object({
  userId: z.string().regex(/^[a-f0-9]{24}$/),
  // Only this device, when set. Otherwise every device the person has.
  endpoint: z.string().optional(),
  message: z.object({
    title: z.string().min(1).max(200),
    body: z.string().max(400),
    link: z.string().startsWith('/'),
    tag: z.string().min(1).max(100),
  }),
});
export type PushJob = z.infer<typeof pushJobSchema>;

// Adds a push to the queue, for the same reasons as an email: the push service is
// another company's server, and a request must not wait on it.
export async function enqueuePush(push: PushJob, session?: ClientSession): Promise<void> {
  const payload = pushJobSchema.parse(push);
  await JobModel.create([{ type: JOB_TYPES.sendPush, payload }], session ? { session } : {});
}
