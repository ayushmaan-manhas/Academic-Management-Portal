import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import * as m from 'motion/react-m';
import { NavLink } from 'react-router';
import { Logo, Tooltip } from '../../../components/ui/index.ts';
import { cn } from '../../../lib/cn.ts';
import { spring } from '../../../motion/tokens.ts';
import type { PortalNavItem } from './portal-nav.ts';

interface PortalSidebarProps {
  navItems: ReadonlyArray<PortalNavItem>;
  collapsed: boolean;
  onToggle: () => void;
}

// The glass sidebar for screens 1024 px and wider. It collapses to icons, and a
// highlight glides to the current page.
export function PortalSidebar({ navItems, collapsed, onToggle }: PortalSidebarProps) {
  return (
    <aside
      className={cn(
        'glass fixed inset-y-3 left-3 z-30 hidden flex-col rounded-card p-3 shadow-soft lg:flex',
        collapsed ? 'w-[4.5rem]' : 'w-64',
      )}
    >
      <div className={cn('flex h-12 items-center', collapsed ? 'justify-center' : 'px-2')}>
        <Logo compact={collapsed} />
      </div>

      <nav aria-label="Portal" className="mt-4 flex-1 overflow-y-auto">
        <ul className="grid gap-1">
          {navItems.map((item) => (
            <li key={item.to}>
              <SidebarLink item={item} collapsed={collapsed} />
            </li>
          ))}
        </ul>
      </nav>

      <button
        type="button"
        onClick={onToggle}
        aria-expanded={!collapsed}
        aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        className={cn(
          'mt-3 flex h-11 items-center gap-3 rounded-control text-sm text-ink-muted transition-colors duration-150 hover:bg-brand/12 hover:text-ink',
          collapsed ? 'justify-center' : 'px-3',
        )}
      >
        {collapsed ? (
          <PanelLeftOpen aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.5} />
        ) : (
          <>
            <PanelLeftClose aria-hidden="true" className="size-5 shrink-0" strokeWidth={1.5} />
            <span>Collapse</span>
          </>
        )}
      </button>
    </aside>
  );
}

function SidebarLink({ item, collapsed }: { item: PortalNavItem; collapsed: boolean }) {
  const Icon = item.icon;
  const hasBadge = item.badge !== undefined && item.badge > 0;

  const link = (
    <NavLink
      to={item.to}
      end={item.end ?? false}
      className={({ isActive }) =>
        cn(
          'relative flex h-11 w-full items-center gap-3 rounded-control text-sm transition-colors duration-150',
          collapsed ? 'justify-center' : 'px-3',
          isActive ? 'font-semibold text-ink' : 'text-ink-muted hover:bg-brand/8 hover:text-ink',
        )
      }
    >
      {({ isActive }) => (
        <>
          {isActive ? (
            // One highlight shared by all links: layoutId makes it glide to the current page.
            <m.span
              layoutId="portal-sidebar-highlight"
              transition={spring.glide}
              className="absolute inset-0 rounded-control border border-brand/45 bg-brand/15"
            />
          ) : null}
          <Icon aria-hidden="true" className="relative size-5 shrink-0" strokeWidth={1.5} />
          <span className={cn('relative truncate', collapsed && 'sr-only')}>{item.label}</span>
          {hasBadge ? (
            <span
              className={cn(
                'grid h-5 min-w-5 place-items-center rounded-full bg-leaf px-1.5 text-[0.6875rem] leading-none font-semibold text-on-leaf tabular-nums',
                collapsed ? 'absolute top-1 right-1.5' : 'relative ml-auto',
              )}
            >
              {item.badge}
              <span className="sr-only"> new</span>
            </span>
          ) : null}
        </>
      )}
    </NavLink>
  );

  // When only icons show, a tooltip gives the name on hover and focus.
  return collapsed ? (
    <Tooltip label={item.label} side="right" className="flex w-full">
      {link}
    </Tooltip>
  ) : (
    link
  );
}
