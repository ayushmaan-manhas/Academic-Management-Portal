import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import type { UserRole } from '@study-shack/shared';
import { LoginUnreachable } from '../../pages/login-unreachable.tsx';
import { PageLoader } from '../../pages/page-loader.tsx';
import { useAuth } from './auth-store.ts';

// Where each role lands after signing in.
export function portalHome(role: UserRole): string {
  return role === 'admin' ? '/admin' : '/student';
}

export function accountPath(role: UserRole): string {
  return `${portalHome(role)}/account`;
}

// Where to go after signing in: back to the page that asked for it, if that page
// belongs to this role's portal; otherwise the portal's home.
export function landingPath(role: UserRole, from: unknown): string {
  const home = portalHome(role);
  return typeof from === 'string' && (from === home || from.startsWith(`${home}/`)) ? from : home;
}

interface RequireAuthProps {
  role: UserRole;
  children: ReactNode;
}

// Wraps a portal. These checks only decide what the browser shows: the API checks
// the same things again on every request, and that is what actually protects the data.
export function RequireAuth({ role, children }: RequireAuthProps) {
  const { status, user, unreachable } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <PageLoader />;

  if (unreachable) return <LoginUnreachable />;

  if (!user) {
    // Remember the page, so signing in can bring the person straight back.
    return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />;
  }

  // A student who opens an admin address goes to their own portal (and the reverse).
  if (user.role !== role) return <Navigate to={portalHome(user.role)} replace />;

  // After the admin resets a password, the only page available is the one that changes it.
  const account = accountPath(user.role);
  if (user.mustChangePassword && location.pathname !== account) {
    return <Navigate to={account} replace />;
  }

  return children;
}

// Wraps the sign-in pages: someone who is already signed in goes to their portal.
export function GuestOnly({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  const location = useLocation();

  if (status === 'loading') return <PageLoader />;
  if (user) {
    const from = (location.state as { from?: unknown } | null)?.from;
    return <Navigate to={landingPath(user.role, from)} replace />;
  }
  return children;
}
