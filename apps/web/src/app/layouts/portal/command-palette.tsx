import { Command } from 'cmdk';
import { LogOut, Moon, Search, Sparkles, Sun, Zap } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { useDialogElement } from '../../../lib/use-dialog.ts';
import { useMotionPreference } from '../../../motion/motion-preference.tsx';
import { useTheme } from '../../theme/theme-provider.tsx';
import type { PortalNavItem } from './portal-nav.ts';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  navItems: ReadonlyArray<PortalNavItem>;
  onSignOut?: (() => void) | undefined;
}

const itemClasses =
  'flex h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm text-ink data-[selected=true]:bg-brand/15';
const groupClasses =
  '[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1.5 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-ink-muted [&_[cmdk-group-heading]]:uppercase';

// The command palette (Ctrl+K): type to jump to any page or run a quick action.
// The window is a native <dialog>; the list, its filtering and its arrow-key
// handling come from cmdk.
export function CommandPalette({ open, onClose, navItems, onSignOut }: CommandPaletteProps) {
  const ref = useDialogElement(open);
  const navigate = useNavigate();
  const { theme, setChoice } = useTheme();
  const { userReduced, systemReduced, setUserReduced } = useMotionPreference();
  const [search, setSearch] = useState('');

  const run = (action: () => void): void => {
    onClose();
    action();
  };

  return (
    <dialog
      ref={ref}
      aria-label="Command palette"
      onClose={() => {
        setSearch('');
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      data-lenis-prevent
      className="modal modal-center glass-strong mx-auto mt-[12vh] mb-auto w-[min(36rem,calc(100vw-1.5rem))] overflow-hidden rounded-card p-0 text-ink shadow-lift"
    >
      <Command label="Command palette" loop>
        <div className="flex items-center gap-3 border-b border-line px-4">
          <Search aria-hidden="true" className="size-5 shrink-0 text-ink-muted" strokeWidth={1.5} />
          <Command.Input
            data-autofocus
            value={search}
            onValueChange={setSearch}
            placeholder="Search pages and actions"
            className="h-14 w-full bg-transparent text-base text-ink outline-none placeholder:text-ink-muted"
          />
          <kbd className="hidden rounded-md border border-line px-1.5 py-0.5 font-body text-xs text-ink-muted sm:block">
            Esc
          </kbd>
        </div>

        <Command.List data-lenis-prevent className="max-h-[min(24rem,55dvh)] overflow-y-auto p-2">
          <Command.Empty className="px-3 py-10 text-center text-sm text-ink-muted">
            Nothing matches “{search}”. Try a page name, like “fees”.
          </Command.Empty>

          <Command.Group heading="Go to" className={groupClasses}>
            {navItems.map((item) => (
              <PaletteItem
                key={item.to}
                value={`go ${item.label}`}
                icon={<item.icon aria-hidden="true" className="size-5" strokeWidth={1.5} />}
                onSelect={() => run(() => void navigate(item.to))}
              >
                {item.label}
              </PaletteItem>
            ))}
          </Command.Group>

          <Command.Group heading="Preferences" className={groupClasses}>
            <PaletteItem
              value="theme dark light appearance"
              icon={
                theme === 'dark' ? (
                  <Sun aria-hidden="true" className="size-5" strokeWidth={1.5} />
                ) : (
                  <Moon aria-hidden="true" className="size-5" strokeWidth={1.5} />
                )
              }
              onSelect={() => run(() => setChoice(theme === 'dark' ? 'light' : 'dark'))}
            >
              Switch to {theme === 'dark' ? 'light' : 'dark'} theme
            </PaletteItem>
            {systemReduced ? null : (
              <PaletteItem
                value="reduce motion animation"
                icon={
                  userReduced ? (
                    <Sparkles aria-hidden="true" className="size-5" strokeWidth={1.5} />
                  ) : (
                    <Zap aria-hidden="true" className="size-5" strokeWidth={1.5} />
                  )
                }
                onSelect={() => run(() => setUserReduced(!userReduced))}
              >
                {userReduced ? 'Turn motion back on' : 'Reduce motion'}
              </PaletteItem>
            )}
          </Command.Group>

          {onSignOut ? (
            <Command.Group heading="Account" className={groupClasses}>
              <PaletteItem
                value="sign out log out exit"
                icon={<LogOut aria-hidden="true" className="size-5" strokeWidth={1.5} />}
                onSelect={() => run(onSignOut)}
              >
                Sign out
              </PaletteItem>
            </Command.Group>
          ) : null}
        </Command.List>
      </Command>
    </dialog>
  );
}

interface PaletteItemProps {
  // The words this item is found by.
  value: string;
  icon: ReactNode;
  onSelect: () => void;
  children: ReactNode;
}

function PaletteItem({ value, icon, onSelect, children }: PaletteItemProps) {
  return (
    <Command.Item value={value} onSelect={onSelect} className={itemClasses}>
      <span className="text-ink-muted">{icon}</span>
      <span>{children}</span>
    </Command.Item>
  );
}
