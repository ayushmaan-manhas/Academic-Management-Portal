import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applySession,
  refreshSession,
  resetAuthStoreForTests,
} from '../features/auth/auth-store.ts';
import { makeSession, makeUser, mockApi } from '../test/api-mock.ts';
import { renderRoutes } from '../test/render.tsx';
import { StartPage } from './start-page.tsx';

const routes = [
  { path: '/start', element: <StartPage /> },
  { path: '/', element: <p>Home page</p> },
  { path: '/sign-in', element: <p>Sign in page</p> },
  { path: '/student', element: <p>Student dashboard</p> },
  { path: '/student/notifications', element: <p>Student notifications</p> },
  { path: '/admin', element: <p>Admin dashboard</p> },
  { path: '/admin/notifications', element: <p>Admin notifications</p> },
];

afterEach(() => {
  resetAuthStoreForTests();
  vi.unstubAllGlobals();
});

describe('where the installed app opens', () => {
  it('waits while the login is being restored', () => {
    resetAuthStoreForTests('loading');
    renderRoutes(routes, '/start');

    // A status region takes no name from its text, so look at what it says.
    expect(screen.getByRole('status')).toHaveTextContent('Loading page');
  });

  it('sends a visitor to Home', async () => {
    resetAuthStoreForTests('signedOut');
    renderRoutes(routes, '/start');

    expect(await screen.findByText('Home page')).toBeInTheDocument();
  });

  it('tells a signed-in person when there is no connection, and does not send them away', async () => {
    mockApi().on('POST /auth/refresh', () => {
      throw new TypeError('Failed to fetch');
    });
    await refreshSession();
    renderRoutes(routes, '/start');

    expect(screen.getByRole('heading', { level: 1, name: /can’t reach/ })).toBeInTheDocument();
  });

  it('sends a student and the teacher to their own portal', async () => {
    resetAuthStoreForTests('signedOut');
    applySession(makeSession(makeUser({ role: 'student' })));
    const first = renderRoutes(routes, '/start');
    expect(await screen.findByText('Student dashboard')).toBeInTheDocument();
    first.unmount();

    applySession(makeSession(makeUser({ role: 'admin' })));
    renderRoutes(routes, '/start');
    expect(await screen.findByText('Admin dashboard')).toBeInTheDocument();
  });

  it('opens the inbox for a pressed notification', async () => {
    resetAuthStoreForTests('signedOut');
    applySession(makeSession(makeUser({ role: 'student' })));
    const first = renderRoutes(routes, '/start?to=notifications');
    expect(await screen.findByText('Student notifications')).toBeInTheDocument();
    first.unmount();

    applySession(makeSession(makeUser({ role: 'admin' })));
    renderRoutes(routes, '/start?to=notifications');
    expect(await screen.findByText('Admin notifications')).toBeInTheDocument();
  });

  it('asks someone who is signed out to sign in before the inbox', async () => {
    resetAuthStoreForTests('signedOut');
    renderRoutes(routes, '/start?to=notifications');

    expect(await screen.findByText('Sign in page')).toBeInTheDocument();
  });
});
