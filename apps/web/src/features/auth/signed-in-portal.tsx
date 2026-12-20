import { useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router';
import type { UserRole } from '@study-shack/shared';
import type { PortalNavItem } from '../../app/layouts/portal/portal-nav.ts';
import { PortalLayout } from '../../app/layouts/portal/portal-layout.tsx';
import { toast } from '../../components/ui/index.ts';
import { useLiveUpdates } from '../notifications/live-updates.ts';
import { NotificationDrawer } from '../notifications/notification-drawer.tsx';
import { useUnreadCount } from '../notifications/notification-queries.ts';
import { signOut, useAuth } from './auth-store.ts';
import { accountPath, RequireAuth } from './guards.tsx';

interface SignedInPortalProps {
  role: UserRole;
  // Shown under the user's name, e.g. "Admin".
  roleLabel: string;
  navItems: ReadonlyArray<PortalNavItem>;
}

// A whole portal: the sign-in check, then the portal shell around the matched page.
export function SignedInPortal({ role, roleLabel, navItems }: SignedInPortalProps) {
  return (
    <RequireAuth role={role}>
      <Shell role={role} roleLabel={roleLabel} navItems={navItems} />
    </RequireAuth>
  );
}

function Shell({ role, roleLabel, navItems }: SignedInPortalProps) {
  const { user } = useAuth();
  const navigate = useNavigate();
  // The live connection lasts as long as the portal is open, whichever page is showing.
  useLiveUpdates();
  const unread = useUnreadCount();
  // The same number as on the bell, beside "Notifications" in the menu.
  const items = useMemo(
    () =>
      navItems.map((item) =>
        item.to === `/${role}/notifications` ? { ...item, badge: unread } : item,
      ),
    [navItems, role, unread],
  );
  // Keeps this browser's push subscription in step with the login. It asks for nothing
  // and does nothing unless the person turned notifications on here before.
  const userId = user?.id;
  useEffect(() => {
    if (!userId) return;
    void import('../push/push-device.ts')
      .then(({ syncPush }) => syncPush(userId))
      .catch(() => undefined);
  }, [userId]);
  if (!user) return null;

  const handleSignOut = (): void => {
    void signOut().then(() => {
      toast.success('You are signed out');
      void navigate('/sign-in', { replace: true });
    });
  };

  return (
    <PortalLayout
      navItems={items}
      user={{ name: user.name, role: roleLabel }}
      unreadCount={unread}
      notifications={({ open, close }) => (
        <NotificationDrawer open={open} close={close} allTo={`/${role}/notifications`} />
      )}
      accountTo={accountPath(role)}
      onSignOut={handleSignOut}
    />
  );
}
