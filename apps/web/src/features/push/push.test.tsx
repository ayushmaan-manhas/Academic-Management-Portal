import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { makeSession, makeUser, mockApi, type ApiMock } from '../../test/api-mock.ts';
import { renderRoutes } from '../../test/render.tsx';
import { applySession, resetAuthStoreForTests } from '../auth/auth-store.ts';
import { DeviceCard } from './device-card.tsx';
import { forgetPushOnThisDevice, keyBytes, syncPush } from './push-device.ts';

// 65 bytes in URL-safe base64, the shape of a real VAPID public key.
const SERVER_KEY = window
  .btoa(String.fromCharCode(...new Uint8Array(65).fill(4)))
  .replace(/\+/g, '-')
  .replace(/\//g, '_')
  .replace(/=+$/, '');
const ENDPOINT = 'https://fcm.googleapis.com/fcm/send/this-browser';
const KEYS = { p256dh: 'browser-public-key', auth: 'browser-secret' };
const CHOICE = 'study-shack:push:u1';
const realUserAgent = navigator.userAgent;

let api: ApiMock;

// A stand-in for the browser's side of push: the permission question, the service
// worker's registration and the subscription the push service hands out.
function fakeBrowser(
  options: {
    permission?: NotificationPermission;
    // What the person answers when asked.
    answer?: NotificationPermission;
    subscribed?: boolean;
    worker?: boolean;
    madeWithKey?: string;
  } = {},
) {
  const state = { permission: options.permission ?? 'default' };
  const subscription = {
    endpoint: ENDPOINT,
    options: { applicationServerKey: keyBytes(options.madeWithKey ?? SERVER_KEY).buffer },
    toJSON: () => ({ endpoint: ENDPOINT, keys: KEYS }),
    unsubscribe: vi.fn(() => {
      browser.current = null;
      return Promise.resolve(true);
    }),
  };
  const browser = {
    current: options.subscribed ? subscription : (null as typeof subscription | null),
    subscription,
    subscribe: vi.fn((_options: { userVisibleOnly: boolean; applicationServerKey: Uint8Array }) => {
      browser.current = subscription;
      return Promise.resolve(subscription);
    }),
    ask: vi.fn(() => {
      state.permission = options.answer ?? 'granted';
      return Promise.resolve(state.permission);
    }),
  };
  const registration = {
    pushManager: {
      getSubscription: () => Promise.resolve(browser.current),
      subscribe: browser.subscribe,
    },
  };
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      getRegistration: () => Promise.resolve(options.worker === false ? undefined : registration),
      ready: Promise.resolve(registration),
    },
  });
  vi.stubGlobal('PushManager', class {});
  vi.stubGlobal('Notification', {
    get permission() {
      return state.permission;
    },
    requestPermission: browser.ask,
  });
  return browser;
}

function show(role: 'student' | 'admin' = 'student') {
  applySession(makeSession(makeUser({ id: 'u1', role })));
  return renderRoutes([{ path: '/', element: <DeviceCard /> }], '/');
}

const theSwitch = () => screen.findByRole('switch', { name: /Notifications on this device/ });

beforeEach(() => {
  resetAuthStoreForTests('signedOut');
  api = mockApi();
  api.on('GET /push/key', { data: { publicKey: SERVER_KEY } });
  api.on('PUT /push/subscription', { data: { saved: true } });
  api.on('DELETE /push/subscription', { data: { removed: true } });
});

afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'serviceWorker');
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: realUserAgent });
  resetAuthStoreForTests();
});

describe('the notifications switch', () => {
  it('is off and unavailable in a browser that cannot do push', async () => {
    show();

    const control = await theSwitch();
    expect(control).toBeDisabled();
    expect(control).not.toBeChecked();
    expect(screen.getByText('This browser cannot show notifications.')).toBeInTheDocument();
  });

  it('asks the browser, subscribes and tells the server when it is turned on', async () => {
    const user = userEvent.setup();
    const browser = fakeBrowser();
    show();

    const control = await theSwitch();
    await waitFor(() => expect(control).toBeEnabled());
    // Nothing is asked until the person presses the switch.
    expect(browser.ask).not.toHaveBeenCalled();
    await user.click(control);

    await waitFor(() => expect(control).toBeChecked());
    expect(browser.ask).toHaveBeenCalledTimes(1);
    expect(browser.subscribe).toHaveBeenCalledWith({
      userVisibleOnly: true,
      applicationServerKey: keyBytes(SERVER_KEY),
    });
    expect(api.callsTo('PUT /push/subscription')[0]?.body).toEqual({
      endpoint: ENDPOINT,
      keys: KEYS,
      greet: true,
    });
    expect(window.localStorage.getItem(CHOICE)).toBe('on');
    expect(screen.getByText(/^On\. Fee reminders/)).toBeInTheDocument();
  });

  it('explains how to unblock when the person refuses', async () => {
    const user = userEvent.setup();
    const browser = fakeBrowser({ answer: 'denied' });
    show();

    const control = await theSwitch();
    await waitFor(() => expect(control).toBeEnabled());
    await user.click(control);

    expect(await screen.findByText('Notifications are blocked for this site')).toBeInTheDocument();
    expect(control).not.toBeChecked();
    expect(control).toBeDisabled();
    expect(browser.subscribe).not.toHaveBeenCalled();
    expect(api.callsTo('PUT /push/subscription')).toHaveLength(0);
  });

  it('removes the device from the server and the browser when it is turned off', async () => {
    const user = userEvent.setup();
    const browser = fakeBrowser({ permission: 'granted', subscribed: true });
    window.localStorage.setItem(CHOICE, 'on');
    show();

    const control = await theSwitch();
    await waitFor(() => expect(control).toBeChecked());
    await user.click(control);

    await waitFor(() => expect(control).not.toBeChecked());
    expect(api.callsTo('DELETE /push/subscription')[0]?.body).toEqual({ endpoint: ENDPOINT });
    expect(browser.subscription.unsubscribe).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(CHOICE)).toBeNull();
  });

  it('tells an iPhone to install the app first', async () => {
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) Safari/604.1',
    });
    show();

    expect(
      await screen.findByText('On an iPhone or iPad, install the app first'),
    ).toBeInTheDocument();
    expect(await theSwitch()).toBeDisabled();
  });

  it('says so when the server has no push keys, in words for each role', async () => {
    fakeBrowser();
    api.on('GET /push/key', { data: { publicKey: null } });
    const student = show('student');
    expect(await screen.findByText(/has not turned push notifications on yet/)).toBeInTheDocument();
    expect(await theSwitch()).toBeDisabled();
    student.unmount();

    show('admin');
    expect(await screen.findByText(/not set up on the server/)).toBeInTheDocument();
  });

  it('offers a retry when the setting cannot load', async () => {
    const user = userEvent.setup();
    fakeBrowser();
    api.on('GET /push/key', { status: 500, error: { code: 'INTERNAL', message: 'Broken' } });
    show();

    expect(await screen.findByText('The notification setting could not load')).toBeInTheDocument();
    api.on('GET /push/key', { data: { publicKey: SERVER_KEY } });
    await user.click(screen.getByRole('button', { name: 'Try again' }));

    await waitFor(async () => expect(await theSwitch()).toBeEnabled());
  });
});

describe('keeping the browser and the server in step', () => {
  it('brings notifications back after signing in again, without asking', async () => {
    const browser = fakeBrowser({ permission: 'granted' });
    window.localStorage.setItem(CHOICE, 'on');
    applySession(makeSession(makeUser({ id: 'u1', role: 'student' })));

    await syncPush('u1');

    expect(browser.ask).not.toHaveBeenCalled();
    expect(browser.subscribe).toHaveBeenCalledTimes(1);
    // No greeting this time: the person did not just turn them on.
    expect(api.callsTo('PUT /push/subscription')[0]?.body).toEqual({
      endpoint: ENDPOINT,
      keys: KEYS,
      greet: false,
    });
  });

  it('drops a subscription the last person left behind', async () => {
    const browser = fakeBrowser({ permission: 'granted', subscribed: true });
    applySession(makeSession(makeUser({ id: 'u1', role: 'student' })));

    await syncPush('u1');

    expect(browser.subscription.unsubscribe).toHaveBeenCalledTimes(1);
    expect(api.calls).toHaveLength(0);
  });

  it('does nothing for someone who never allowed notifications', async () => {
    const browser = fakeBrowser({ permission: 'default' });
    window.localStorage.setItem(CHOICE, 'on');

    await syncPush('u1');

    expect(browser.subscribe).not.toHaveBeenCalled();
    expect(api.calls).toHaveLength(0);
  });

  it('makes a new subscription when the server’s keys were replaced', async () => {
    const otherKey = SERVER_KEY.replace(/^../, 'AA');
    const browser = fakeBrowser({ permission: 'granted', subscribed: true, madeWithKey: otherKey });
    window.localStorage.setItem(CHOICE, 'on');
    applySession(makeSession(makeUser({ id: 'u1', role: 'student' })));

    await syncPush('u1');

    expect(browser.subscription.unsubscribe).toHaveBeenCalledTimes(1);
    expect(browser.subscribe).toHaveBeenCalledTimes(1);
  });

  it('stops listening on sign-out, and remembers the choice for next time', async () => {
    const browser = fakeBrowser({ permission: 'granted', subscribed: true });
    window.localStorage.setItem(CHOICE, 'on');

    await forgetPushOnThisDevice();

    expect(browser.subscription.unsubscribe).toHaveBeenCalledTimes(1);
    expect(window.localStorage.getItem(CHOICE)).toBe('on');
  });
});
