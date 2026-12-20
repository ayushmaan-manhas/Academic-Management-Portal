import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { passwordStrength } from '@study-shack/shared';
import { ThemeProvider } from '../../app/theme/theme-provider.tsx';
import { PasswordInput } from '../../components/ui/index.ts';
import { PasswordStrength } from '../../components/ui/password-strength.tsx';
import { ApiError, apiGet } from '../../lib/api-client.ts';
import { MotionPreferenceProvider } from '../../motion/motion-preference.tsx';
import { SignInPage } from '../../pages/auth/sign-in-page.tsx';
import { makeSession, makeUser, mockApi, type ApiMock } from '../../test/api-mock.ts';
import { AuthBoot } from './auth-boot.tsx';
import {
  bootSession,
  getAuthState,
  refreshSession,
  resetAuthStoreForTests,
  signIn,
  signOut,
} from './auth-store.ts';
import { GuestOnly, landingPath, RequireAuth } from './guards.tsx';

const HINT_KEY = 'study-shack:signed-in';
let api: ApiMock;

beforeEach(() => {
  resetAuthStoreForTests();
  api = mockApi();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function Providers({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return (
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <MotionPreferenceProvider>{children}</MotionPreferenceProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

function Where() {
  const location = useLocation();
  return <p>at {location.pathname}</p>;
}

// A tiny version of the app's routes: the sign-in page and one page per portal.
function renderApp(initialPath: string) {
  const router = createMemoryRouter(
    [
      {
        path: '/sign-in',
        element: (
          <GuestOnly>
            <SignInPage />
          </GuestOnly>
        ),
      },
      {
        path: '/admin/*',
        element: (
          <RequireAuth role="admin">
            <Where />
          </RequireAuth>
        ),
      },
      {
        path: '/student/*',
        element: (
          <RequireAuth role="student">
            <Where />
          </RequireAuth>
        ),
      },
      { path: '*', element: <Where /> },
    ],
    { initialEntries: [initialPath] },
  );
  render(
    <Providers>
      <AuthBoot />
      <RouterProvider router={router} />
    </Providers>,
  );
  return router;
}

describe('the sign-in state', () => {
  it('does not call the API on start for a visitor who never signed in', async () => {
    await bootSession();
    expect(getAuthState().status).toBe('signedOut');
    expect(api.calls).toHaveLength(0);
  });

  it('signs a returning person back in with the refresh cookie', async () => {
    window.localStorage.setItem(HINT_KEY, '1');
    api.on('POST /auth/refresh', { data: makeSession() });

    await bootSession();
    expect(getAuthState()).toMatchObject({ status: 'signedIn', user: { name: 'Asha Rao' } });
  });

  it('signs out, and forgets the hint, when the refresh cookie no longer works', async () => {
    window.localStorage.setItem(HINT_KEY, '1');
    api.on('POST /auth/refresh', {
      status: 401,
      error: { code: 'UNAUTHENTICATED', message: 'Your session has ended. Sign in again.' },
    });

    await bootSession();
    expect(getAuthState().status).toBe('signedOut');
    expect(window.localStorage.getItem(HINT_KEY)).toBeNull();
  });

  it('signs a returning person in when the connection comes back', async () => {
    window.localStorage.setItem(HINT_KEY, '1');
    api.on('POST /auth/refresh', () => {
      throw new TypeError('Failed to fetch');
    });
    await bootSession();
    expect(getAuthState().status).toBe('signedOut');

    api.on('POST /auth/refresh', { data: makeSession() });
    window.dispatchEvent(new Event('online'));
    await waitFor(() => expect(getAuthState().status).toBe('signedIn'));
  });

  it('asks nothing when the connection comes back for a visitor', async () => {
    await bootSession();
    window.dispatchEvent(new Event('online'));
    expect(api.calls).toHaveLength(0);
  });

  it('keeps the access token out of storage', async () => {
    api.on('POST /auth/login', { data: makeSession(makeUser(), 'secret-access-token') });
    await signIn({ username: 'teacher', password: 'correct-horse-9' });

    const stored =
      JSON.stringify({ ...window.localStorage }) + JSON.stringify({ ...window.sessionStorage });
    expect(stored).not.toContain('secret-access-token');
    expect(window.localStorage.getItem(HINT_KEY)).toBe('1');
  });

  it('shares one refresh between callers that ask at the same moment', async () => {
    api.on('POST /auth/refresh', { data: makeSession() });
    const [first, second] = await Promise.all([refreshSession(), refreshSession()]);

    expect(first).toBe('token-1');
    expect(second).toBe('token-1');
    expect(api.callsTo('POST /auth/refresh')).toHaveLength(1);
  });

  it('signs out on this device even if the server cannot be reached', async () => {
    api.on('POST /auth/login', { data: makeSession() });
    await signIn({ username: 'teacher', password: 'correct-horse-9' });
    api.on('POST /auth/logout', { status: 500, error: { code: 'INTERNAL_ERROR', message: 'x' } });

    await signOut();
    expect(getAuthState()).toEqual({ status: 'signedOut', user: null });
    expect(window.localStorage.getItem(HINT_KEY)).toBeNull();
  });
});

describe('the API client', () => {
  it('sends the access token, and quietly renews it when it has run out', async () => {
    api.on('POST /auth/login', { data: makeSession(makeUser(), 'old-token') });
    await signIn({ username: 'teacher', password: 'correct-horse-9' });

    api.on('POST /auth/refresh', { data: makeSession(makeUser(), 'new-token') });
    api.on('GET /auth/sessions', ({ headers }) =>
      headers.Authorization === 'Bearer new-token'
        ? { data: ['a device'] }
        : { status: 401, error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' } },
    );

    await expect(apiGet('/auth/sessions')).resolves.toEqual(['a device']);
    expect(api.callsTo('GET /auth/sessions').map((call) => call.headers.Authorization)).toEqual([
      'Bearer old-token',
      'Bearer new-token',
    ]);
    expect(api.callsTo('POST /auth/refresh')).toHaveLength(1);
  });

  it('signs out when the renewal fails too, and reports the original error', async () => {
    api.on('POST /auth/login', { data: makeSession() });
    await signIn({ username: 'teacher', password: 'correct-horse-9' });
    const unauthenticated = {
      status: 401,
      error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' },
    };
    api.on('GET /auth/sessions', unauthenticated);
    api.on('POST /auth/refresh', unauthenticated);

    await expect(apiGet('/auth/sessions')).rejects.toMatchObject({ status: 401 });
    expect(getAuthState().status).toBe('signedOut');
  });

  it('does not try to renew for a visitor', async () => {
    api.on('GET /auth/me', {
      status: 401,
      error: { code: 'UNAUTHENTICATED', message: 'Sign in to continue.' },
    });

    await expect(apiGet('/auth/me')).rejects.toBeInstanceOf(ApiError);
    expect(api.callsTo('POST /auth/refresh')).toHaveLength(0);
  });

  it('turns a dropped connection into a clear error', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(apiGet('/health')).rejects.toMatchObject({
      code: 'NETWORK_ERROR',
      message: 'Could not reach the server. Check your connection and try again.',
    });
  });
});

describe('route guards', () => {
  it('holds a signed-in person’s page while the server cannot be reached', async () => {
    window.localStorage.setItem(HINT_KEY, '1');
    api.on('POST /auth/refresh', () => {
      throw new TypeError('Failed to fetch');
    });
    renderApp('/student/fees');
    expect(
      await screen.findByRole('heading', { level: 1, name: /can’t reach/ }),
    ).toBeInTheDocument();

    api.on('POST /auth/refresh', { data: makeSession(makeUser({ role: 'student' })) });
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('at /student/fees')).toBeInTheDocument();
  });

  it('sends a visitor who opens a portal to the sign-in page', async () => {
    renderApp('/admin/students');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  });

  it('brings the person back to the page they asked for after signing in', async () => {
    const user = userEvent.setup();
    api.on('POST /auth/login', { data: makeSession() });
    renderApp('/admin/students');

    await user.type(await screen.findByLabelText('Username'), 'Teacher');
    await user.type(screen.getByLabelText('Password'), 'correct-horse-9');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText('at /admin/students')).toBeInTheDocument();
    // The username is sent trimmed and in lowercase.
    expect(api.callsTo('POST /auth/login')[0]?.body).toEqual({
      username: 'teacher',
      password: 'correct-horse-9',
    });
  });

  it('keeps each role in its own portal', async () => {
    window.localStorage.setItem(HINT_KEY, '1');
    api.on('POST /auth/refresh', { data: makeSession(makeUser({ role: 'student' })) });

    renderApp('/admin');
    expect(await screen.findByText('at /student')).toBeInTheDocument();
  });

  it('holds someone who must change their password on the account page', async () => {
    window.localStorage.setItem(HINT_KEY, '1');
    api.on('POST /auth/refresh', {
      data: makeSession(makeUser({ role: 'student', mustChangePassword: true })),
    });

    renderApp('/student/fees');
    expect(await screen.findByText('at /student/account')).toBeInTheDocument();
  });

  it('sends someone who is already signed in away from the sign-in page', async () => {
    window.localStorage.setItem(HINT_KEY, '1');
    api.on('POST /auth/refresh', { data: makeSession() });

    renderApp('/sign-in');
    expect(await screen.findByText('at /admin')).toBeInTheDocument();
  });

  it('only returns to a page inside the signed-in role’s own portal', () => {
    expect(landingPath('admin', '/admin/students')).toBe('/admin/students');
    expect(landingPath('student', '/admin/students')).toBe('/student');
    expect(landingPath('admin', '/administrator')).toBe('/admin');
    expect(landingPath('admin', 'https://example.com')).toBe('/admin');
    expect(landingPath('student', undefined)).toBe('/student');
  });
});

describe('the sign-in page', () => {
  it('asks for both fields before calling the API', async () => {
    const user = userEvent.setup();
    renderApp('/sign-in');

    await user.click(await screen.findByRole('button', { name: 'Sign in' }));
    expect(await screen.findByText('Enter your username.')).toBeInTheDocument();
    expect(screen.getByText('Enter your password.')).toBeInTheDocument();
    expect(api.callsTo('POST /auth/login')).toHaveLength(0);
  });

  it.each([
    ['INVALID_CREDENTIALS', 401, 'Wrong username or password', true],
    ['ACCOUNT_LOCKED', 423, 'Account locked for a short while', true],
    ['ACCOUNT_PENDING', 403, 'Waiting for approval', false],
    ['ACCOUNT_REJECTED', 403, 'Registration not approved', false],
    ['ACCOUNT_DISABLED', 403, 'This account is turned off', false],
  ])('explains %s in plain words', async (code, status, title, offersReset) => {
    const user = userEvent.setup();
    api.on('POST /auth/login', {
      status,
      error: { code, message: 'Too many wrong passwords. Try again in 15 minutes.' },
    });
    renderApp('/sign-in');

    await user.type(await screen.findByLabelText('Username'), 'riya');
    await user.type(screen.getByLabelText('Password'), 'whatever-1');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(await screen.findByText(title)).toBeInTheDocument();
    expect(Boolean(screen.queryByRole('link', { name: 'Reset your password' }))).toBe(offersReset);
    // The password is cleared and ready to be typed again; the username stays.
    await waitFor(() => expect(screen.getByLabelText('Password')).toHaveValue(''));
    expect(screen.getByLabelText('Username')).toHaveValue('riya');
    expect(screen.getByLabelText('Password')).toHaveFocus();
  });

  it('remembers the username only when asked', async () => {
    const user = userEvent.setup();
    api.on('POST /auth/login', { data: makeSession() });
    renderApp('/sign-in');

    await user.type(await screen.findByLabelText('Username'), 'teacher');
    await user.type(screen.getByLabelText('Password'), 'correct-horse-9');
    await user.click(screen.getByRole('checkbox', { name: 'Remember my username' }));
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await screen.findByText('at /admin');
    expect(window.localStorage.getItem('study-shack:remembered-username')).toBe('teacher');
    // The password is never remembered.
    expect(JSON.stringify({ ...window.localStorage })).not.toContain('correct-horse-9');
  });
});

describe('preferences follow the account', () => {
  it('applies the account’s theme on sign-in, then saves a change made here', async () => {
    const user = userEvent.setup();
    const account = makeUser({ preferences: { theme: 'light', reduceMotion: true } });
    api.on('POST /auth/login', { data: makeSession(account) });
    api.on('PATCH /me/preferences', ({ body }) => ({
      data: { ...account, preferences: { ...account.preferences, ...(body as object) } },
    }));
    renderApp('/sign-in');
    expect(document.documentElement.dataset.theme).toBe('dark');

    await user.type(await screen.findByLabelText('Username'), 'teacher');
    await user.type(screen.getByLabelText('Password'), 'correct-horse-9');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('light'));
    expect(document.documentElement.dataset.reduceMotion).toBe('true');
    // Adopting the account's choices is not a change, so nothing is sent back.
    expect(api.callsTo('PATCH /me/preferences')).toHaveLength(0);
  });
});

describe('password helpers', () => {
  it('scores a password from very weak to strong', () => {
    expect(passwordStrength('')).toBe(0);
    expect(passwordStrength('abc')).toBeLessThanOrEqual(1);
    expect(passwordStrength('aaaaaaaaaaaa')).toBe(1);
    expect(passwordStrength('sunflower')).toBe(1);
    expect(passwordStrength('Sunflower9')).toBe(3);
    expect(passwordStrength('Brighter-Future-42')).toBe(4);
  });

  it('says the strength in words, not only colour', () => {
    const { rerender } = render(<PasswordStrength password="" />);
    expect(screen.getByRole('status')).toHaveTextContent('Use at least 8 characters');

    rerender(<PasswordStrength password="abc" />);
    expect(screen.getByRole('status')).toHaveTextContent('Password strength: Too short');

    rerender(<PasswordStrength password="Brighter-Future-42" />);
    expect(screen.getByRole('status')).toHaveTextContent('Password strength: Strong');
  });

  it('shows and hides the password, and warns about Caps Lock', async () => {
    const user = userEvent.setup();
    render(<PasswordInput label="Password" />);
    const field = screen.getByLabelText('Password');

    expect(field).toHaveAttribute('type', 'password');
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(field).toHaveAttribute('type', 'text');
    await user.click(screen.getByRole('button', { name: 'Hide password' }));
    expect(field).toHaveAttribute('type', 'password');

    await user.click(field);
    await user.keyboard('{CapsLock}a');
    expect(screen.getByText('Caps Lock is on.')).toBeInTheDocument();
    await user.keyboard('{CapsLock}a');
    expect(screen.queryByText('Caps Lock is on.')).not.toBeInTheDocument();
  });
});
