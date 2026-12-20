/// <reference lib="webworker" />
import { appLinkOf, isWorthSaving, pushMessageOf, routeOf } from './sw-routes.ts';

// The service worker: a small script the browser keeps for this site and runs in the
// background, apart from any page. It does three jobs:
//
// 1. Opening at once, and with no connection. It saves the app's "shell" (index.html,
//    the first script and style, the fonts and icons) on the device and answers page
//    visits from that copy.
// 2. Keeping the code a person has used, so pages they opened before open offline too.
// 3. Showing push notifications, and opening the app when one is pressed.
//
// It never saves anything from /api: private data stays on the server.
//
// It is built on its own, into /sw.js, by the plugin in vite.config.ts, which also fills
// in the three values below. It runs in production builds only.

declare const self: ServiceWorkerGlobalScope;
// Changes whenever any built file changes. A new version means a new worker.
declare const __SW_VERSION__: string;
// The files saved at install: the shell.
declare const __SW_SHELL__: string[];
// Every file of this build under /assets. Saved copies of anything else are old.
declare const __SW_ASSETS__: string[];

const SHELL_CACHE = `shell-${__SW_VERSION__}`;
const ASSET_CACHE = 'assets';
const SHELL_PAGE = '/index.html';
const shellFiles = new Set(__SW_SHELL__);
const buildAssets = new Set(__SW_ASSETS__);
// A saved file is found by its address alone. Many web servers answer with
// `Vary: Origin`, and the page asks for its script with an Origin header that the request
// which saved it did not have. Without this the saved script is not found, and the app
// opens blank with no connection.
const BY_ADDRESS: CacheQueryOptions = { ignoreVary: true };

// ---------- Install and update ----------

// Install: save the shell. If one file fails, the install fails and the browser tries
// again later; the worker in use carries on untouched.
async function saveShell(): Promise<void> {
  const cache = await caches.open(SHELL_CACHE);
  for (const url of __SW_SHELL__) {
    // `reload` skips the browser's own cache, so the saved copy is the server's.
    const response = await fetch(new Request(url, { cache: 'reload' }));
    if (!response.ok) throw new Error(`Could not save ${url} (${response.status})`);
    // Some web hosts answer /index.html with a redirect to /. A redirected answer may
    // not be used for a page visit, so keep its contents as a plain answer.
    const clean = response.redirected
      ? new Response(await response.blob(), {
          status: response.status,
          statusText: response.statusText,
          headers: response.headers,
        })
      : response;
    await cache.put(url, clean);
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(saveShell());
});

// Activate: this version now answers the pages. Clear out what older versions saved.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys()) {
        if (name.startsWith('shell-') && name !== SHELL_CACHE) await caches.delete(name);
      }
      const assets = await caches.open(ASSET_CACHE);
      for (const request of await assets.keys()) {
        if (!buildAssets.has(new URL(request.url).pathname)) await assets.delete(request);
      }
      // Take charge of the pages that are already open (the very first visit).
      await self.clients.claim();
    })(),
  );
});

// ---------- Requests ----------

async function fromShell(request: Request): Promise<Response> {
  const cache = await caches.open(SHELL_CACHE);
  return (await cache.match(SHELL_PAGE, BY_ADDRESS)) ?? fetch(request);
}

async function fromSaved(request: Request): Promise<Response> {
  const saved = await caches.match(request, BY_ADDRESS);
  if (saved) return saved;
  const response = await fetch(request);
  if (isWorthSaving(response)) {
    const copy = response.clone();
    void caches.open(ASSET_CACHE).then((cache) => cache.put(request, copy));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const route = routeOf(request, self.location.origin, shellFiles);
  if (route === 'pass') return;
  event.respondWith(route === 'shell' ? fromShell(request) : fromSaved(request));
});

// ---------- Messages from the page ----------

interface PageMessage {
  type?: unknown;
  urls?: unknown;
}

self.addEventListener('message', (event) => {
  const message = (event.data ?? {}) as PageMessage;

  // The person pressed "Reload" on the "new version" notice: stop waiting and take over.
  if (message.type === 'SKIP_WAITING') {
    void self.skipWaiting();
    return;
  }

  // The page lists the built files it has loaded. Saving them means the pages this
  // person has opened will open offline. Only files of this build are taken.
  if (message.type === 'KEEP' && Array.isArray(message.urls)) {
    const wanted = message.urls.filter(
      (url): url is string => typeof url === 'string' && buildAssets.has(url),
    );
    event.waitUntil(
      (async () => {
        const cache = await caches.open(ASSET_CACHE);
        for (const url of wanted) {
          if (await caches.match(url, BY_ADDRESS)) continue;
          try {
            const response = await fetch(url);
            if (isWorthSaving(response)) await cache.put(url, response);
          } catch {
            // Offline, or the file is gone: it will be saved when it is next fetched.
          }
        }
      })(),
    );
  }
});

// ---------- Push notifications ----------

function readPush(event: PushEvent): unknown {
  try {
    return event.data?.json() as unknown;
  } catch {
    return null;
  }
}

self.addEventListener('push', (event) => {
  const message = pushMessageOf(readPush(event));
  event.waitUntil(
    self.registration.showNotification(message.title, {
      body: message.body,
      icon: '/icons/icon-192.png',
      // The small one-colour symbol in Android's status bar.
      badge: '/icons/badge-96.png',
      // A newer message with the same tag takes this one's place.
      tag: message.tag,
      data: { link: message.link },
    }),
  );
});

// A notification was pressed: bring the app forward on that message's page.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const link = appLinkOf((event.notification.data as { link?: unknown } | null)?.link);

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (open) {
        // The app is open: show it and let its own router change the page, with no reload.
        await open.focus();
        open.postMessage({ type: 'OPEN', link });
        return;
      }
      await self.clients.openWindow(link);
    })(),
  );
});
