import { Ellipsis } from 'lucide-react';
import * as m from 'motion/react-m';
import { useState } from 'react';
import { NavLink } from 'react-router';
import { Drawer, ReduceMotionSwitch } from '../../../components/ui/index.ts';
import { cn } from '../../../lib/cn.ts';
import { spring } from '../../../motion/tokens.ts';
import type { PortalNavItem } from './portal-nav.ts';

// How many destinations fit beside the "More" button.
const VISIBLE_TABS = 4;

const tabClasses =
  'relative flex h-14 w-full flex-col items-center justify-center gap-1 rounded-control text-[0.6875rem] leading-none transition-colors duration-150';

// The tab bar at the bottom of the screen on phones and tablets (below 1024 px).
// It shows the first four destinations; "More" opens a sheet with all of them.
export function PortalBottomTabs({ navItems }: { navItems: ReadonlyArray<PortalNavItem> }) {
  const [moreOpen, setMoreOpen] = useState(false);
  const needsMore = navItems.length > VISIBLE_TABS + 1;
  const visible = needsMore ? navItems.slice(0, VISIBLE_TABS) : navItems;

  return (
    <>
      <nav
        aria-label="Portal"
        className="glass-strong fixed inset-x-0 bottom-0 z-30 border-x-0 border-b-0 px-2 pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        <ul className="mx-auto flex max-w-lg items-stretch gap-1 py-1.5">
          {visible.map((item) => {
            const Icon = item.icon;
            const hasBadge = item.badge !== undefined && item.badge > 0;
            return (
              <li key={item.to} className="flex-1">
                <NavLink
                  to={item.to}
                  end={item.end ?? false}
                  className={({ isActive }) =>
                    cn(tabClasses, isActive ? 'font-semibold text-ink' : 'text-ink-muted')
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive ? (
                        <m.span
                          layoutId="portal-tabs-highlight"
                          transition={spring.glide}
                          className="absolute inset-0 rounded-control border border-brand/45 bg-brand/15"
                        />
                      ) : null}
                      <span className="relative">
                        <Icon aria-hidden="true" className="size-5" strokeWidth={1.5} />
                        {hasBadge ? (
                          <span className="absolute -top-1.5 -right-2.5 grid h-4 min-w-4 place-items-center rounded-full bg-leaf px-1 text-[0.625rem] font-semibold text-on-leaf tabular-nums">
                            {item.badge}
                            <span className="sr-only"> new</span>
                          </span>
                        ) : null}
                      </span>
                      <span className="relative max-w-full truncate px-1">
                        {item.shortLabel ?? item.label}
                      </span>
                    </>
                  )}
                </NavLink>
              </li>
            );
          })}
          {needsMore ? (
            <li className="flex-1">
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={moreOpen}
                className={cn(tabClasses, 'text-ink-muted')}
              >
                <Ellipsis aria-hidden="true" className="size-5" strokeWidth={1.5} />
                <span>More</span>
              </button>
            </li>
          ) : null}
        </ul>
      </nav>

      <Drawer open={moreOpen} onClose={() => setMoreOpen(false)} title="Menu" side="bottom">
        <ul className="grid gap-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end ?? false}
                  onClick={() => setMoreOpen(false)}
                  className={({ isActive }) =>
                    cn(
                      'flex h-12 items-center gap-3 rounded-control px-3 text-sm transition-colors duration-150',
                      isActive
                        ? 'border border-brand/45 bg-brand/15 font-semibold text-ink'
                        : 'text-ink-muted hover:bg-brand/8 hover:text-ink',
                    )
                  }
                >
                  <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.5} />
                  {item.label}
                </NavLink>
              </li>
            );
          })}
        </ul>
        <div className="mt-4 border-t border-line pt-4">
          <ReduceMotionSwitch />
        </div>
      </Drawer>
    </>
  );
}
