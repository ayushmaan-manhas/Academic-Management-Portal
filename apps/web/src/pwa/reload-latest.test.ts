import { afterEach, describe, expect, it, vi } from 'vitest';
import { reloadLatest } from './reload-latest.ts';

afterEach(() => {
  Reflect.deleteProperty(navigator, 'serviceWorker');
});

// A stand-in for the browser's service worker container.
function fakeWorkers(options: { waiting: boolean; offline?: boolean }) {
  const container = new EventTarget();
  const postMessage = vi.fn(() => container.dispatchEvent(new Event('controllerchange')));
  const registration = {
    installing: null,
    waiting: options.waiting ? { postMessage } : null,
    update: vi.fn(() =>
      options.offline ? Promise.reject(new TypeError('offline')) : Promise.resolve(),
    ),
  };
  Object.assign(container, { getRegistration: () => Promise.resolve(registration) });
  Object.defineProperty(navigator, 'serviceWorker', { value: container, configurable: true });
  return { postMessage, registration };
}

describe('reloading on the newest version', () => {
  it('lets a new version take over before it reloads', async () => {
    const { postMessage, registration } = fakeWorkers({ waiting: true });
    const reload = vi.fn(() => expect(postMessage).toHaveBeenCalled());
    await reloadLatest(reload);
    expect(registration.update).toHaveBeenCalledOnce();
    expect(postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(reload).toHaveBeenCalledOnce();
  });

  it('just reloads when there is no new version, no connection or no service worker', async () => {
    const reload = vi.fn();
    fakeWorkers({ waiting: false });
    await reloadLatest(reload);
    fakeWorkers({ waiting: true, offline: true });
    await reloadLatest(reload);
    Reflect.deleteProperty(navigator, 'serviceWorker');
    await reloadLatest(reload);
    expect(reload).toHaveBeenCalledTimes(3);
  });
});
