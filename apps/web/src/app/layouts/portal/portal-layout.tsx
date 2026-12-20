import { BellOff } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { Outlet, useLocation } from 'react-router';
import { Drawer, EmptyState } from '../../../components/ui/index.ts';
import { cn } from '../../../lib/cn.ts';
import { readStored, writeStored } from '../../../lib/storage.ts';
import { AuroraBackdrop } from '../aurora-backdrop.tsx';
import { CommandPalette } from './command-palette.tsx';
import { PortalBottomTabs } from './portal-bottom-tabs.tsx';
import type { PortalNavItem, PortalUser } from './portal-nav.ts';
import { PortalSidebar } from './portal-sidebar.tsx';
import { PortalTopBar } from './portal-top-bar.tsx';

const SIDEBAR_KEY = 'study-shack:sidebar-collapsed';

interface PortalLayoutProps {
  navItems: ReadonlyArray<PortalNavItem>;
  user: PortalUser;
  unreadCount?: number;
  // What the notification drawer shows. It is told whether the drawer is open, so it
  // can wait to load until then, and how to close the drawer when a link is followed.
  // The styleguide demo leaves it out.
  notifications?: (drawer: { open: boolean; close: () => void }) => ReactNode;
  // Page content. Leave it out to render the matched child route.
  children?: ReactNode;
  // The portal's "Account and security" page, and what Sign out does.
  // The styleguide demo leaves both out.
  accountTo?: string;
  onSignOut?: () => void;
}

// The frame around the student and admin portals:
// - 1024 px and up: a glass sidebar that collapses to icons.
// - Below that: a bottom tab bar.
// - A top bar with the page title, command palette (Ctrl+K), bell and theme toggle.
// Portals don't use smooth scrolling, and their motion stays within 150 to 300 ms.
export function PortalLayout({
  navItems,
  user,
  unreadCount = 0,
  notifications,
  children,
  accountTo,
  onSignOut,
}: PortalLayoutProps) {
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useState(() => readStored(SIDEBAR_KEY) === 'true');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);

  // The title is the name of the page we are on: the nav item with the longest matching path.
  const current = [...navItems]
    .sort((a, b) => b.to.length - a.to.length)
    .find((item) => (item.end ? pathname === item.to : pathname.startsWith(item.to)));

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const toggleSidebar = (): void => {
    const next = !collapsed;
    setCollapsed(next);
    writeStored(SIDEBAR_KEY, next ? 'true' : null);
  };

  return (
    <div className="relative isolate min-h-dvh">
      <AuroraBackdrop />
      <a
        href="#main"
        className="sr-only rounded-full bg-leaf px-5 py-3 text-sm font-medium text-on-leaf focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50"
      >
        Skip to content
      </a>

      <PortalSidebar navItems={navItems} collapsed={collapsed} onToggle={toggleSidebar} />

      <div className={cn(collapsed ? 'lg:pl-[5.25rem]' : 'lg:pl-[16.75rem]')}>
        <PortalTopBar
          title={current?.label ?? 'Portal'}
          user={user}
          unreadCount={unreadCount}
          onOpenPalette={() => setPaletteOpen(true)}
          onOpenNotifications={() => setNotificationsOpen(true)}
          accountTo={accountTo}
          onSignOut={onSignOut}
        />
        <main
          id="main"
          tabIndex={-1}
          className="px-4 pt-6 pb-28 outline-none lg:px-6 lg:pt-8 lg:pb-10"
        >
          {children ?? <Outlet />}
        </main>
      </div>

      <PortalBottomTabs navItems={navItems} />

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        navItems={navItems}
        onSignOut={onSignOut}
      />

      <Drawer
        open={notificationsOpen}
        onClose={() => setNotificationsOpen(false)}
        title="Notifications"
      >
        {notifications ? (
          notifications({
            open: notificationsOpen,
            close: () => setNotificationsOpen(false),
          })
        ) : (
          <EmptyState
            icon={BellOff}
            title="You're all caught up"
            description="New notifications from your teacher will appear here."
          />
        )}
      </Drawer>
    </div>
  );
}
