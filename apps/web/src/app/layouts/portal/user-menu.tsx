import { ChevronDown, LogOut, ShieldCheck } from 'lucide-react';
import { useCallback, useId, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Avatar } from '../../../components/ui/index.ts';
import { cn } from '../../../lib/cn.ts';
import { useDismiss } from '../../../lib/use-dismiss.ts';
import type { PortalUser } from './portal-nav.ts';

interface UserMenuProps {
  user: PortalUser;
  // The "Account and security" page of this portal.
  accountTo: string;
  onSignOut: () => void;
}

const itemClasses =
  'flex h-11 w-full items-center gap-3 rounded-xl px-3 text-left text-sm text-ink transition-colors duration-150 hover:bg-brand/12 focus-visible:bg-brand/12';

// The signed-in user at the right of the top bar. Pressing it opens a small menu with
// the account page and Sign out. Escape or a press outside closes it.
export function UserMenu({ user, accountTo, onSignOut }: UserMenuProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  const close = useCallback(() => setOpen(false), []);
  useDismiss(rootRef, open, close);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Account menu for ${user.name}`}
        className="flex items-center gap-3 rounded-full p-0.5 pr-1 transition-colors duration-150 hover:bg-brand/12 xl:pr-3"
      >
        <Avatar name={user.name} src={user.photoUrl} size="md" />
        <span className="hidden text-left leading-tight xl:block">
          <span className="block text-sm font-medium text-ink">{user.name}</span>
          <span className="block text-xs text-ink-muted">{user.role}</span>
        </span>
        <ChevronDown
          aria-hidden="true"
          strokeWidth={1.5}
          className={cn(
            'hidden size-4 text-ink-muted transition-[rotate] duration-200 xl:block',
            open && 'rotate-180',
          )}
        />
      </button>

      {open ? (
        <div
          id={menuId}
          role="menu"
          aria-label="Account"
          onKeyDown={(event) => {
            // Escape is handled by useDismiss; put the focus back on the button as well.
            if (event.key === 'Escape') triggerRef.current?.focus();
          }}
          className="glass-strong absolute top-full right-0 z-40 mt-2 w-60 origin-top-right rounded-card p-2 shadow-lift transition-[opacity,scale] duration-150 ease-out-expo starting:scale-95 starting:opacity-0"
        >
          <div className="border-b border-line px-3 pt-1.5 pb-3 xl:hidden">
            <p className="truncate text-sm font-medium text-ink">{user.name}</p>
            <p className="text-xs text-ink-muted">{user.role}</p>
          </div>
          <Link to={accountTo} role="menuitem" onClick={close} className={cn(itemClasses, 'mt-1')}>
            <ShieldCheck aria-hidden="true" className="size-5 text-ink-muted" strokeWidth={1.5} />
            Account and security
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              close();
              onSignOut();
            }}
            className={itemClasses}
          >
            <LogOut aria-hidden="true" className="size-5 text-ink-muted" strokeWidth={1.5} />
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}
