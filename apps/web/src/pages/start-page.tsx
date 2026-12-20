import { Navigate, useSearchParams } from 'react-router';
import { useAuth } from '../features/auth/auth-store.ts';
import { portalHome } from '../features/auth/guards.tsx';
import { LoginUnreachable } from './login-unreachable.tsx';
import { PageLoader } from './page-loader.tsx';

// Where the installed app opens (`start_url` in the manifest), and where a push
// notification with no page of its own leads (`?to=notifications`).
//
// It shows nothing itself, unless the login cannot be renewed for want of a connection. Someone who is signed in goes to their portal, or to their
// Notifications page; everyone else goes to Home, or to Sign in.
export function StartPage() {
  const { status, user, unreachable } = useAuth();
  const [params] = useSearchParams();
  const wantsInbox = params.get('to') === 'notifications';

  if (status === 'loading') return <PageLoader fill />;

  if (unreachable) return <LoginUnreachable />;

  if (!user) return <Navigate to={wantsInbox ? '/sign-in' : '/'} replace />;

  const home = portalHome(user.role);
  return <Navigate to={wantsInbox ? `${home}/notifications` : home} replace />;
}
