import type { PushMessage } from '@study-shack/shared';

// The service worker's decisions, kept apart from the worker itself so they can be
// tested: which requests it answers, and what a push turns into.

// What the worker does with a request:
// - pass:      nothing. The browser asks the network as if there were no worker.
// - shell:     answer a page visit with the saved index.html (the app then draws the page).
// - asset:     a built file with a hash in its name. It never changes, so the saved copy
//              is used, and a new one is saved the first time it is fetched.
// - precached: a file saved when the app was installed (icons, the manifest).
export type SwRoute = 'pass' | 'shell' | 'asset' | 'precached';

export interface SwRequest {
  method: string;
  // "navigate" when the browser is opening a page.
  mode: string;
  url: string;
}

// Never answered from the device: live and private data, uploads and the worker itself.
const NETWORK_ONLY = ['/api/', '/socket.io/', '/uploads/'];

export function routeOf(
  request: SwRequest,
  origin: string,
  precached: ReadonlySet<string>,
): SwRoute {
  if (request.method !== 'GET') return 'pass';
  const url = new URL(request.url);
  // Map tiles and anything else from another site.
  if (url.origin !== origin) return 'pass';
  const path = url.pathname;
  if (path === '/sw.js' || NETWORK_ONLY.some((prefix) => path.startsWith(prefix))) return 'pass';
  if (request.mode === 'navigate') return 'shell';
  if (path.startsWith('/assets/')) return 'asset';
  return precached.has(path) ? 'precached' : 'pass';
}

// Whether an answer may be kept as a built file: whole, successful and from this site.
// A web page is never one. Once a new version is out, a server set up for a single-page
// app answers an old file's address with index.html and a 200.
export function isWorthSaving(response: Pick<Response, 'status' | 'type' | 'headers'>): boolean {
  return (
    response.status === 200 &&
    response.type === 'basic' &&
    !(response.headers.get('content-type') ?? '').includes('text/html')
  );
}

// Where a pressed notification leads when it names no page of its own.
export const INBOX_LINK = '/start?to=notifications';

// A link from a push may only be a page of this app.
export function appLinkOf(link: unknown): string {
  return typeof link === 'string' && link.startsWith('/') && !link.startsWith('//')
    ? link
    : INBOX_LINK;
}

const text = (value: unknown, fallback: string, max: number): string =>
  typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : fallback;

// Reads a push's data. Whatever arrives, the person is shown something sensible: the
// browser insists that every push shows a notification.
export function pushMessageOf(data: unknown): PushMessage {
  const record = typeof data === 'object' && data !== null ? (data as Record<string, unknown>) : {};
  return {
    title: text(record.title, 'The Study Shack', 120),
    body: text(record.body, 'You have a new notification.', 300),
    link: appLinkOf(record.link),
    tag: text(record.tag, 'study-shack', 100),
  };
}
