import { generateVAPIDKeys, sendNotification, WebPushError } from 'web-push';
import { isPushServiceAddress, type PushMessage } from '@study-shack/shared';
import type { Env } from '../../config/env.js';

// One browser's push address and the two keys its messages are encrypted with.
export interface PushTarget {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

// "gone" means the push service no longer knows this address: the person cleared the
// browser's data, removed the app or blocked notifications. The address is of no more use.
export type PushOutcome = 'sent' | 'gone';

// Anything that can deliver a push. The worker only knows this interface, so tests can
// plug in their own, as with the mailer.
export interface Pusher {
  send(target: PushTarget, message: PushMessage): Promise<PushOutcome>;
}

// How long the push service keeps a message for a device that is switched off.
const KEEP_SECONDS = 12 * 60 * 60;

// Sends through the browsers' push services. The message is encrypted for that one
// browser, and signed with our VAPID keys: a key pair that tells the push service the
// message really comes from this server. Returns null when the keys are not set.
export function createPusher(env: Env): Pusher | null {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT } = env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !VAPID_SUBJECT) return null;
  const vapidDetails = {
    subject: VAPID_SUBJECT,
    publicKey: VAPID_PUBLIC_KEY,
    privateKey: VAPID_PRIVATE_KEY,
  };

  return {
    async send(target, message) {
      // Checked when the address was saved, and again here: this server must never be
      // made to call an address of someone's choosing.
      if (!isPushServiceAddress(target.endpoint)) return 'gone';
      try {
        await sendNotification(target, JSON.stringify(message), {
          vapidDetails,
          TTL: KEEP_SECONDS,
          urgency: 'normal',
          timeout: 10_000,
        });
        return 'sent';
      } catch (err) {
        if (err instanceof WebPushError && [404, 410].includes(err.statusCode)) {
          return 'gone';
        }
        // The push service's answer can repeat the address, which is private. Keep the reason short.
        const status = err instanceof WebPushError ? ` (${err.statusCode})` : '';
        throw new Error(`The push service did not take the message${status}.`, { cause: err });
      }
    },
  };
}

// A new key pair, for `npm run push:keys`.
export function newVapidKeys(): { publicKey: string; privateKey: string } {
  return generateVAPIDKeys();
}
