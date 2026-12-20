// Reloads the page on the newest version of the site.
//
// A plain reload is not enough once a service worker is in charge: it answers with the
// version it saved. If the server has moved on, that version may ask for files that are
// gone, and reloading would fail in the same way again. So look for a new version first,
// let it take over, and then reload.
//
// The error page imports this file directly. It must not be loaded on demand: a file that
// cannot be loaded is the very problem it solves.

const WAIT_MS = 10_000;

function settled(worker: ServiceWorker): Promise<void> {
  return new Promise((resolve) => {
    const look = (): void => {
      if (worker.state !== 'installing') resolve();
    };
    worker.addEventListener('statechange', look);
    look();
  });
}

async function takeNewVersion(): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return;
  await registration.update();
  if (registration.installing) await settled(registration.installing);
  const next = registration.waiting;
  if (!next) return;
  const tookOver = new Promise<void>((resolve) => {
    navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true });
  });
  next.postMessage({ type: 'SKIP_WAITING' });
  await tookOver;
}

export async function reloadLatest(
  reload: () => void = () => window.location.reload(),
): Promise<void> {
  if ('serviceWorker' in navigator) {
    // Offline, or too slow: reload anyway.
    const tooLong = new Promise<void>((resolve) => window.setTimeout(resolve, WAIT_MS));
    await Promise.race([takeNewVersion().catch(() => undefined), tooLong]);
  }
  reload();
}
