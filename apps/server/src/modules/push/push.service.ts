import { Types, type ClientSession } from 'mongoose';
import {
  MAX_PUSH_DEVICES,
  PUSH_BODY_MAX,
  type PushConfig,
  type PushMessage,
  type PushSubscriptionInput,
} from '@study-shack/shared';
import { getEnv } from '../../config/env.js';
import { enqueuePush, type PushJob } from '../../jobs/queue.js';
import { AppError } from '../../lib/app-error.js';
import type { Pusher } from '../../lib/push/pusher.js';
import { withTransaction } from '../../lib/with-transaction.js';
import { SessionModel } from '../auth/session.model.js';
import { PushSubscriptionModel } from './push-subscription.model.js';

// Where a push leads when its message has no place of its own inside the app. The
// website's start page sends each person to their own Notifications page.
export const PUSH_FALLBACK_LINK = '/start?to=notifications';

export function pushIsOn(): boolean {
  const env = getEnv();
  return Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT);
}

// The public half of the server's key pair. The browser needs it to subscribe, and it
// is safe to hand out: only the private half can sign a message.
export function pushConfig(): PushConfig {
  return { publicKey: pushIsOn() ? (getEnv().VAPID_PUBLIC_KEY ?? null) : null };
}

// A push opens the app, so its link must be a path on this website. Anything else (a
// web address the teacher added to a message) is read in the app's own inbox instead.
export function pushLinkOf(link: string | null | undefined): string {
  return link && link.startsWith('/') && !link.startsWith('//') ? link : PUSH_FALLBACK_LINK;
}

export function pushBodyOf(body: string): string {
  const text = body.replace(/\s+/g, ' ').trim();
  return text.length > PUSH_BODY_MAX ? `${text.slice(0, PUSH_BODY_MAX - 1).trimEnd()}…` : text;
}

interface DeviceOwner {
  id: string;
  familyId: string;
}

// Saves this browser's subscription for the signed-in person. Saving it again only
// refreshes it. If the browser was someone else's before, it is theirs no longer.
export async function saveSubscription(
  owner: DeviceOwner,
  input: PushSubscriptionInput,
  userAgent: string,
): Promise<{ saved: true }> {
  if (!pushIsOn()) {
    throw new AppError(409, 'PUSH_OFF', 'Push notifications are not set up on this server.');
  }
  const userId = new Types.ObjectId(owner.id);
  const now = new Date();

  await withTransaction(async (session) => {
    await PushSubscriptionModel.findOneAndUpdate(
      { endpoint: input.endpoint },
      {
        $set: {
          userId,
          familyId: owner.familyId,
          keys: input.keys,
          userAgent: userAgent.slice(0, 300),
          lastSeenAt: now,
        },
      },
      { upsert: true, session },
    );

    // A person's oldest devices give way once they have more than the limit.
    const extra = await PushSubscriptionModel.find({ userId }, { _id: 1 })
      .sort({ lastSeenAt: -1 })
      .skip(MAX_PUSH_DEVICES)
      .session(session)
      .lean();
    if (extra.length > 0) {
      await PushSubscriptionModel.deleteMany(
        { _id: { $in: extra.map((doc) => doc._id) } },
        { session },
      );
    }

    // A first push, to this device only, so the person sees at once that it works.
    if (input.greet) {
      await enqueuePush(
        {
          userId: owner.id,
          endpoint: input.endpoint,
          message: {
            title: 'Notifications are on',
            body: 'News from The Study Shack will reach you on this device.',
            link: PUSH_FALLBACK_LINK,
            tag: 'push-on',
          },
        },
        session,
      );
    }
  });
  return { saved: true };
}

// Removes this browser's subscription, if it is the caller's. Someone else's address
// is left alone, and the answer is the same either way.
export async function removeSubscription(
  userId: string,
  endpoint: string,
): Promise<{ removed: true }> {
  await PushSubscriptionModel.deleteOne({ endpoint, userId });
  return { removed: true };
}

// Signing out on a device ends its notifications at once.
export async function removeDevicesOfLogin(familyId: string): Promise<void> {
  await PushSubscriptionModel.deleteMany({ familyId });
}

// Queues a push for each of these people who has a device. Call it inside the
// transaction that writes their inbox items, so a push exists only for a saved message.
export async function queuePushes(
  pushes: Array<{ userId: Types.ObjectId; message: PushMessage }>,
  session: ClientSession,
): Promise<void> {
  if (!pushIsOn() || pushes.length === 0) return;
  const withDevice = await PushSubscriptionModel.distinct(
    'userId',
    { userId: { $in: pushes.map((push) => push.userId) } },
    { session },
  );
  const reachable = new Set(withDevice.map(String));
  for (const push of pushes) {
    if (!reachable.has(String(push.userId))) continue;
    await enqueuePush({ userId: String(push.userId), message: push.message }, session);
  }
}

// The worker's part: sends one queued push to the person's devices (or to the one
// device the job names).
//
// - A device whose login has ended gets nothing, and its subscription is deleted.
// - An address the push service no longer knows is deleted.
// - If a send fails for another reason the job fails and is tried again. A device that
//   already got the message shows it once: the same `tag` takes the earlier one's place.
export async function sendQueuedPush(
  job: PushJob,
  pusher: Pusher,
  now = new Date(),
): Promise<void> {
  const devices = await PushSubscriptionModel.find({
    userId: job.userId,
    ...(job.endpoint ? { endpoint: job.endpoint } : {}),
  }).lean();

  let failure: unknown;
  for (const device of devices) {
    const loginIsAlive = await SessionModel.exists({
      userId: device.userId,
      familyId: device.familyId,
      revokedAt: null,
      expiresAt: { $gt: now },
    });
    if (!loginIsAlive) {
      await PushSubscriptionModel.deleteOne({ _id: device._id });
      continue;
    }
    try {
      const outcome = await pusher.send(
        { endpoint: device.endpoint, keys: device.keys },
        job.message,
      );
      if (outcome === 'gone') await PushSubscriptionModel.deleteOne({ _id: device._id });
    } catch (err) {
      failure ??= err;
    }
  }
  if (failure) throw failure instanceof Error ? failure : new Error('A push could not be sent.');
}
