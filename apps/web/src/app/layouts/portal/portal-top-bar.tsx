import { Bell, Search } from 'lucide-react';
import { Avatar, LogoMark, ThemeToggle, Tooltip } from '../../../components/ui/index.ts';
import type { PortalUser } from './portal-nav.ts';
import { UserMenu } from './user-menu.tsx';

interface PortalTopBarProps {
  title: string;
  user: PortalUser;
  unreadCount: number;
  onOpenPalette: () => void;
  onOpenNotifications: () => void;
  // With these two, the user's name becomes a menu with the account page and Sign out.
  accountTo?: string | undefined;
  onSignOut?: (() => void) | undefined;
}

// The bar across the top of the portal: page title, the command palette button,
// the notification bell, the theme toggle and the signed-in user.
export function PortalTopBar({
  title,
  user,
  unreadCount,
  onOpenPalette,
  onOpenNotifications,
  accountTo,
  onSignOut,
}: PortalTopBarProps) {
  const bellLabel =
    unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications, none unread';

  return (
    <header className="glass-strong sticky top-0 z-20 flex h-16 items-center gap-3 border-x-0 border-t-0 px-4 lg:top-3 lg:mx-3 lg:rounded-card lg:border lg:px-5">
      <LogoMark className="size-8 shrink-0 lg:hidden" />
      <h1 className="min-w-0 flex-1 truncate font-display text-base font-medium text-ink sm:text-lg">
        {title}
      </h1>

      <button
        type="button"
        onClick={onOpenPalette}
        aria-label="Search pages and actions"
        aria-keyshortcuts="Control+K"
        className="flex h-10 items-center gap-2.5 rounded-full border border-line bg-surface-sunken/60 px-3 text-sm text-ink-muted transition-colors duration-150 hover:border-brand/60 hover:text-ink md:w-64"
      >
        <Search aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.5} />
        <span className="hidden flex-1 text-left md:block">Search or jump to</span>
        <kbd className="hidden rounded-md border border-line px-1.5 py-0.5 font-body text-xs md:block">
          Ctrl K
        </kbd>
      </button>

      <Tooltip label="Notifications" side="bottom" align="end">
        <button
          type="button"
          onClick={onOpenNotifications}
          aria-label={bellLabel}
          aria-haspopup="dialog"
          className="relative grid size-10 shrink-0 place-items-center rounded-full text-ink-muted transition-colors duration-150 hover:bg-brand/12 hover:text-ink"
        >
          <Bell aria-hidden="true" className="size-5" strokeWidth={1.5} />
          {unreadCount > 0 ? (
            <span
              // A new key each time the number changes, so the badge pops again.
              key={unreadCount}
              aria-hidden="true"
              className="absolute top-1 right-1 grid h-4 min-w-4 animate-pop place-items-center rounded-full bg-leaf px-1 text-[0.625rem] leading-none font-semibold text-on-leaf tabular-nums"
            >
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          ) : null}
        </button>
      </Tooltip>

      <ThemeToggle className="hidden sm:grid" />

      {accountTo && onSignOut ? (
        <UserMenu user={user} accountTo={accountTo} onSignOut={onSignOut} />
      ) : (
        <div className="flex items-center gap-3">
          <Avatar name={user.name} src={user.photoUrl} size="md" />
          <div className="hidden leading-tight xl:block">
            <p className="text-sm font-medium text-ink">{user.name}</p>
            <p className="text-xs text-ink-muted">{user.role}</p>
          </div>
        </div>
      )}
    </header>
  );
}
