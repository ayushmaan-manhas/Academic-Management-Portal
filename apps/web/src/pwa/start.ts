import { toast } from 'sonner';

// The app-like parts that can wait until the page has loaded: registering the service
// worker, telling the person about a new version, and saying when the connection drops.
// main.tsx loads this file on its own, after the `load` event, so none of it is in the
// first download.

interface StartOptions {
  // Opens a page of the app without reloading (the router's navigate).
  open: (link: string) => void;
}

const CONNECTION_TOAST = 'connection';
const UPDATE_TOAST = 'app-update';
const HOUR = 60 * 60 * 1000;

// ---------- Offline and back ----------

function sayOffline(): void {
  toast.warning('You are offline', {
    id: CONNECTION_TOAST,
    duration: Infinity,
    description: 'Most pages need a connection. We will tell you when it is back.',
  });
}

function watchConnection(): void {
  // Already offline when the app opens (the installed app, started with no signal).
  // The toaster itself loads a moment after the page, so give it that moment.
  if (!navigator.onLine) window.setTimeout(sayOffline, 1500);
  window.addEventListener('offline', sayOffline);
  window.addEventListener('online', () => {
    toast.success('You are back online', {
      id: CONNECTION_TOAST,
      duration: 4000,
      description: undefined,
    });
  });
}

// ---------- The service worker ----------

// Tells the worker which built files this page has already loaded, so it saves them
// too. Without this, the very first visit would leave the device with the shell only:
// those files were fetched before the worker was in charge.
function keepLoadedFiles(): void {
  const worker = navigator.serviceWorker.controller;
  if (!worker) return;
  const urls = performance
    .getEntriesByType('resource')
    .map((entry) => new URL(entry.name, window.location.href))
    .filter((url) => url.origin === window.location.origin && url.pathname.startsWith('/assets/'))
    .map((url) => url.pathname);
  worker.postMessage({ type: 'KEEP', urls: [...new Set(urls)] });
}

async function registerWorker({ open }: StartOptions): Promise<void> {
  let registration: ServiceWorkerRegistration;
  try {
    registration = await navigator.serviceWorker.register('/sw.js');
  } catch {
    // Private browsing, or a browser that refuses: the site works as a normal website.
    return;
  }

  // True once the person has pressed "Reload" on the notice below.
  let reloading = false;

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // A new worker took charge. After "Reload" that is the new version: show it.
    // Otherwise it is the first worker ever, taking over a page that is already open.
    if (reloading) window.location.reload();
    else keepLoadedFiles();
  });

  // A pressed notification, while the app is open: the worker asks for its page.
  navigator.serviceWorker.addEventListener('message', (event) => {
    const data = event.data as { type?: unknown; link?: unknown } | null;
    if (data?.type === 'OPEN' && typeof data.link === 'string') open(data.link);
  });

  // A new version waits until every open page lets go of the old one, so that a page
  // never mixes old and new files. The person decides when: "Reload" tells the waiting
  // worker to take over, and the page reloads when it has.
  const offerUpdate = (worker: ServiceWorker): void => {
    toast('A new version is ready', {
      id: UPDATE_TOAST,
      duration: Infinity,
      description: 'Reload to get the latest fixes and features.',
      action: {
        label: 'Reload',
        onClick: () => {
          reloading = true;
          worker.postMessage({ type: 'SKIP_WAITING' });
        },
      },
    });
  };

  if (registration.waiting && navigator.serviceWorker.controller) {
    offerUpdate(registration.waiting);
  }
  registration.addEventListener('updatefound', () => {
    const worker = registration.installing;
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      // "installed" with a worker already in charge means an update, not a first install.
      if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(worker);
    });
  });

  // The installed app can stay open for days. Look for a new version when it comes
  // back to the front, at most once an hour.
  let lastCheck = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible' || Date.now() - lastCheck < HOUR) return;
    lastCheck = Date.now();
    registration.update().catch(() => undefined);
  });

  keepLoadedFiles();
}

export function startPwa(options: StartOptions): void {
  watchConnection();
  // Production builds only: in development Vite serves the files itself, and a worker
  // answering from saved copies would hide every change.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) void registerWorker(options);
}
