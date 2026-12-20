import { z } from 'zod';

// Push notifications (Web Push): a message that reaches a phone or computer even when
// the app is closed. The browser asks its maker's push service (Google's for Chrome,
// Mozilla's for Firefox, Apple's for Safari) for an address, called a subscription. Our
// server posts an encrypted message to that address and the service hands it to the device.

// The only places a subscription's address may point at. The server calls that address,
// so it must not be one a person can make up (their own server, or a machine inside our
// network). These are the push services of the browsers people use.
export const PUSH_SERVICE_HOSTS = [
  'fcm.googleapis.com',
  'android.googleapis.com',
  'updates.push.services.mozilla.com',
  'web.push.apple.com',
  'notify.windows.com',
] as const;

// `https://`, a plain host name, then nothing or a path. The pattern is strict on purpose:
// no user name, no port and no odd characters before the path, so the host that is
// checked here is the host the request really goes to.
const PUSH_ADDRESS = /^https:\/\/([a-z0-9-]+(?:\.[a-z0-9-]+)+)(?:\/[\x21-\x7e]*)?$/i;

export function isPushServiceAddress(address: string): boolean {
  const host = PUSH_ADDRESS.exec(address)?.[1]?.toLowerCase();
  if (!host) return false;
  return PUSH_SERVICE_HOSTS.some((allowed) => host === allowed || host.endsWith(`.${allowed}`));
}

// The two keys the browser makes for a subscription, in URL-safe base64. The server
// encrypts each message with them, so the push service in the middle cannot read it.
const keySchema = (max: number) =>
  z
    .string()
    .min(16)
    .max(max)
    .regex(/^[A-Za-z0-9_-]+=*$/);

// PUT /push/subscription: what `PushSubscription.toJSON()` gives in the browser.
export const pushSubscriptionInputSchema = z.object({
  endpoint: z
    .string()
    .max(1000)
    .refine(isPushServiceAddress, 'This is not the address of a known push service.'),
  keys: z.object({
    p256dh: keySchema(200),
    auth: keySchema(100),
  }),
  // True when the person has just turned notifications on. The server then sends a
  // first push, so they see at once that it works. A browser that is only checking in
  // again leaves it out.
  greet: z.boolean().default(false),
});
export type PushSubscriptionInput = z.infer<typeof pushSubscriptionInputSchema>;

// DELETE /push/subscription
export const pushUnsubscribeSchema = z.object({
  endpoint: z.string().min(1).max(1000),
});
export type PushUnsubscribeInput = z.infer<typeof pushUnsubscribeSchema>;

// GET /push/key. `publicKey` is null when the server has no push keys: push is then off.
export interface PushConfig {
  publicKey: string | null;
}

// What the server sends and the service worker shows.
export interface PushMessage {
  title: string;
  body: string;
  // Where pressing the notification leads, as a path on the website.
  link: string;
  // A later message with the same tag takes the earlier one's place on the device.
  tag: string;
}

export const PUSH_BODY_MAX = 180;
// How many devices one person may have notifications on. The oldest gives way.
export const MAX_PUSH_DEVICES = 10;
