import { useSyncExternalStore } from 'react';
import type { AuthSession, AuthUser, LoginInput } from '@study-shack/shared';
import { apiPost, ApiError, setAuthHooks } from '../../lib/api-client.ts';
import { readStored, writeStored } from '../../lib/storage.ts';

// Who is signed in. This lives outside React so the API client can read the token,
// and every component that calls useAuth() re-renders when it changes.
//
// The access token is kept only in memory (this variable). It is never written to
// localStorage, where any script on the page could read it. After a page reload it is
// gone, and the httpOnly refresh cookie quietly gets a new one ("silent refresh").

export type AuthStatus = 'loading' | 'signedIn' | 'signedOut';

export interface AuthState {
  status: AuthStatus;
  user: AuthUser | null;
  // This browser has a login, but the server could not be reached to renew it. The person
  // is shown that, not the sign-in form.
  unreachable?: true;
}

// A flag that says "this browser has signed in before". It holds no secret. It saves
// visitors who never signed in from a pointless refresh call on every page, and it
// lets other tabs notice a sign-in or sign-out (see the storage listener below).
const HINT_KEY = 'study-shack:signed-in';
const REFRESH_LOCK = 'study-shack:refresh';

let state: AuthState = { status: 'loading', user: null };
let accessToken: string | null = null;
let refreshing: Promise<string | null> | null = null;
const listeners = new Set<() => void>();

function setState(next: AuthState): void {
  state = next;
  for (const listener of listeners) listener();
}

function adopt(session: AuthSession): void {
  accessToken = session.accessToken;
  writeStored(HINT_KEY, '1');
  setState({ status: 'signedIn', user: session.user });
}

function clear(): void {
  accessToken = null;
  writeStored(HINT_KEY, null);
  setState({ status: 'signedOut', user: null });
}

async function requestRefresh(): Promise<string | null> {
  try {
    const session = await apiPost<AuthSession>('/auth/refresh', undefined, { auth: false });
    adopt(session);
    return session.accessToken;
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) {
      clear();
    } else {
      // The server could not be reached. Keep the hint, so the login is tried again when
      // the connection is back, or on the next page load.
      accessToken = null;
      setState({ status: 'signedOut', user: null, unreachable: true });
    }
    return null;
  }
}

// Gets a new access token. Calls that arrive while one is in flight share it, and the
// Web Locks API makes tabs take turns: each use of the refresh token replaces it, so two
// tabs sending the same one at once would look like theft and end the login.
export function refreshSession(): Promise<string | null> {
  refreshing ??= (
    typeof navigator !== 'undefined' && 'locks' in navigator
      ? navigator.locks.request(REFRESH_LOCK, requestRefresh)
      : requestRefresh()
  ).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

// Runs once when the app starts: signs the person back in if this browser has a login.
export async function bootSession(): Promise<void> {
  if (state.status !== 'loading') return;
  if (readStored(HINT_KEY) !== '1') {
    setState({ status: 'signedOut', user: null });
    return;
  }
  await refreshSession();
}

export async function signIn(input: LoginInput): Promise<AuthUser> {
  const session = await apiPost<AuthSession>('/auth/login', input, { auth: false });
  adopt(session);
  return session.user;
}

export async function signOut(): Promise<void> {
  // This browser stops listening for push notifications. The code for that is only
  // fetched now; most visitors never need it.
  try {
    await (await import('../push/push-device.ts')).forgetPushOnThisDevice();
  } catch {
    // The server forgets this device's subscription on sign-out either way.
  }
  try {
    await apiPost('/auth/logout', undefined, { auth: false });
  } catch {
    // Signed out on this device either way; the refresh token will simply expire.
  }
  clear();
}

// After a password change the API hands back a fresh access token for this device.
export function applySession(session: AuthSession): void {
  adopt(session);
}

// After the user's own details change (preferences).
export function setUser(user: AuthUser): void {
  if (state.status === 'signedIn') setState({ status: 'signedIn', user });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// The current access token, for the live connection (features/notifications). Null
// when signed out.
export function getAccessToken(): string | null {
  return accessToken;
}

export function getAuthState(): AuthState {
  return state;
}

export function useAuth(): AuthState {
  return useSyncExternalStore(subscribe, getAuthState);
}

setAuthHooks({ getAccessToken: () => accessToken, refresh: refreshSession });

if (typeof window !== 'undefined') {
  // The connection is back. Someone whose login could not be renewed without it (the
  // installed app, opened with no signal) is signed in again without typing anything.
  window.addEventListener('online', () => {
    if (state.unreachable) void refreshSession();
  });

  // Another tab signed out or in: follow it.
  window.addEventListener('storage', (event) => {
    if (event.key !== HINT_KEY) return;
    if (event.newValue === null && (state.status === 'signedIn' || state.unreachable)) {
      accessToken = null;
      setState({ status: 'signedOut', user: null });
    } else if (event.newValue === '1' && state.status === 'signedOut') {
      void refreshSession();
    }
  });
}

// Tests start each case from a clean slate.
export function resetAuthStoreForTests(status: AuthStatus = 'loading'): void {
  accessToken = null;
  refreshing = null;
  state = { status, user: null };
  for (const listener of listeners) listener();
}
