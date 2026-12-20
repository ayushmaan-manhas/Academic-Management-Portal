import { accountNav } from '../../content/site.ts';
import { useAuth } from './auth-store.ts';
import { portalHome } from './guards.tsx';

interface AccountLink {
  to: string;
  label: string;
}

// The account links in the public header, menu and footer.
// Visitors see Register and Sign in. Someone who is signed in sees a way into their portal.
export function useAccountLinks(): { primary: AccountLink; secondary: AccountLink | null } {
  const { user } = useAuth();
  if (user) {
    return { primary: { to: portalHome(user.role), label: 'My portal' }, secondary: null };
  }
  return { primary: accountNav.register, secondary: accountNav.signIn };
}
