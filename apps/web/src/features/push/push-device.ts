import type { PushConfig } from '@study-shack/shared';
import { apiDelete, apiGet, apiPut } from '../../lib/api-client.ts';
import { readStored, writeStored } from '../../lib/storage.ts';
import { isAppleTouchDevice, isInstalledApp } from '../../pwa/install.ts';

// Push notifications on this browser: asking permission, getting the browser's
// subscription from its push service, and keeping our server in step with it.

// - on / off:      the person's choice on this device
// - blocked:       they (or the browser) refused; only the browser's settings can undo it
// - needs-install: an iPhone or iPad, where push works only in the installed app
// - no-worker:     no service worker here (development, or private browsing)
// - server-off:    the server has no push keys
// - unsupported:   this browser cannot do it
export type PushState =
  'on' | 'off' | 'blocked' | 'needs-install' | 'no-worker' | 'server-off' | 'unsupported';

// "This person turned notifications on, on this browser." It lets a sign-in bring them
// back without asking again, and keeps the next person on a shared computer from
// inheriting them.
const choiceKey = (userId: string): string => `study-shack:push:${userId}`;

function supported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
}

// The server's public key arrives as URL-safe base64. The browser wants the raw bytes.
export function keyBytes(publicKey: string): Uint8Array<ArrayBuffer> {
  const base64 = publicKey.replace(/-/g, '+').replace(/_/g, '/');
  const text = window.atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, '='));
  const bytes = new Uint8Array(new ArrayBuffer(text.length));
  for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index);
  return bytes;
}

function madeWith(subscription: PushSubscription, publicKey: string): boolean {
  const used = subscription.options.applicationServerKey;
  if (!used) return false;
  const a = new Uint8Array(used);
  const b = keyBytes(publicKey);
  return a.length === b.length && a.every((byte, index) => byte === b[index]);
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function readPushState(publicKey: string | null): Promise<PushState> {
  if (!supported()) {
    return isAppleTouchDevice() && !isInstalledApp() ? 'needs-install' : 'unsupported';
  }
  if (!publicKey) return 'server-off';
  if (Notification.permission === 'denied') return 'blocked';
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return 'no-worker';
  const subscription = await registration.pushManager.getSubscription();
  return subscription && Notification.permission === 'granted' ? 'on' : 'off';
}

// Gets this browser's subscription (making one if needed) and gives it to the server.
async function subscribeAndSave(publicKey: string, greet: boolean): Promise<void> {
  const registration = await navigator.serviceWorker.ready;
  let subscription = await registration.pushManager.getSubscription();
  // A subscription made with other keys (the server's keys were replaced) is of no use.
  if (subscription && !madeWith(subscription, publicKey)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  subscription ??= await registration.pushManager.subscribe({
    // Every push will show a notification. Browsers allow nothing else.
    userVisibleOnly: true,
    applicationServerKey: keyBytes(publicKey),
  });
  const { endpoint, keys } = subscription.toJSON();
  await apiPut('/push/subscription', { endpoint, keys, greet });
}

// The person pressed the switch. Asking for permission must start from a press like
// this one: browsers ignore, or count against the site, a request that comes unasked.
export async function turnPushOn(userId: string, publicKey: string): Promise<PushState> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') return permission === 'denied' ? 'blocked' : 'off';
  await subscribeAndSave(publicKey, true);
  writeStored(choiceKey(userId), 'on');
  return 'on';
}

export async function turnPushOff(userId: string): Promise<PushState> {
  writeStored(choiceKey(userId), null);
  const subscription = await currentSubscription();
  if (subscription) {
    try {
      await apiDelete('/push/subscription', { endpoint: subscription.endpoint });
    } catch {
      // Unsubscribing below is enough: the push service then refuses the server's next
      // message, and the server forgets the address.
    }
    await subscription.unsubscribe();
  }
  return 'off';
}

// Runs when a portal opens. It asks for nothing; it only keeps things in step:
// - this person had notifications on here: make sure the server knows this browser
//   under their new login (a sign-out removed it)
// - the browser still holds someone else's subscription: drop it
export async function syncPush(userId: string): Promise<void> {
  if (!supported() || Notification.permission !== 'granted') return;
  if (!(await navigator.serviceWorker.getRegistration())) return;
  const chosen = readStored(choiceKey(userId)) === 'on';
  if (!chosen) {
    await (await currentSubscription())?.unsubscribe();
    return;
  }
  const { publicKey } = await apiGet<PushConfig>('/push/key');
  if (publicKey) await subscribeAndSave(publicKey, false);
}

// Signing out: this browser stops listening. (The server has already forgotten it.)
// The person's choice is kept, so signing in again brings their notifications back.
export async function forgetPushOnThisDevice(): Promise<void> {
  if (!supported()) return;
  await (await currentSubscription())?.unsubscribe();
}
