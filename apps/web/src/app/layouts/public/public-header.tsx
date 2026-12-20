import { Menu } from 'lucide-react';
import { useMotionValueEvent, useScroll } from 'motion/react';
import * as m from 'motion/react-m';
import { useState } from 'react';
import { NavLink, useLocation } from 'react-router';
import { ButtonLink, Logo, ThemeToggle } from '../../../components/ui/index.ts';
import { publicNav } from '../../../content/site.ts';
import { useAccountLinks } from '../../../features/auth/use-account-links.ts';
import { cn } from '../../../lib/cn.ts';
import { useReducedMotion } from '../../../motion/motion-preference.tsx';
import { spring } from '../../../motion/tokens.ts';
import { MobileMenu } from './mobile-menu.tsx';

// The floating glass bar at the top of every public page.
// - It slides away when you scroll down and comes back when you scroll up.
// - On wide screens a highlight glides between the links under the pointer.
// - Below 1024 px the links move into a full-screen menu.
export function PublicHeader() {
  const reduced = useReducedMotion();
  const { scrollY } = useScroll();
  const [hidden, setHidden] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const account = useAccountLinks();

  useMotionValueEvent(scrollY, 'change', (current) => {
    const previous = scrollY.getPrevious() ?? 0;
    setHidden(current > 240 && current > previous);
  });

  return (
    <>
      <header
        className={cn(
          'fixed inset-x-0 top-0 z-40 px-3 pt-3 transition-[translate] duration-300 ease-out-expo focus-within:translate-y-0 sm:px-5',
          hidden && !reduced && '-translate-y-[130%]',
        )}
      >
        <div className="glass-strong mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 rounded-full pr-2.5 pl-4 shadow-soft sm:pl-6">
          <Logo />
          <DesktopNav />
          <div className="flex items-center gap-1.5">
            <ThemeToggle />
            {account.secondary ? (
              <ButtonLink
                to={account.secondary.to}
                variant="ghost"
                size="sm"
                className="hidden rounded-full sm:inline-flex"
              >
                {account.secondary.label}
              </ButtonLink>
            ) : null}
            <ButtonLink
              to={account.primary.to}
              size="sm"
              magnetic
              className="hidden rounded-full sm:inline-flex"
            >
              {account.primary.label}
            </ButtonLink>
            <button
              type="button"
              onClick={() => setMenuOpen(true)}
              aria-label="Open menu"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              className="grid size-10 place-items-center rounded-full text-ink transition-colors duration-150 hover:bg-brand/12 lg:hidden"
            >
              <Menu aria-hidden="true" className="size-5" strokeWidth={1.5} />
            </button>
          </div>
        </div>
      </header>
      <MobileMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
    </>
  );
}

function DesktopNav() {
  const { pathname } = useLocation();
  // The link under the pointer or keyboard focus. The highlight sits there, or on the current page.
  const [pointed, setPointed] = useState<string | null>(null);
  const current =
    publicNav.find((link) => (link.end ? pathname === link.to : pathname.startsWith(link.to)))
      ?.to ?? null;
  const highlighted = pointed ?? current;

  return (
    <nav aria-label="Main" className="hidden lg:block">
      <ul className="flex items-center gap-1" onPointerLeave={() => setPointed(null)}>
        {publicNav.map((link) => (
          <li key={link.to}>
            <NavLink
              to={link.to}
              end={link.end ?? false}
              onPointerEnter={() => setPointed(link.to)}
              onFocus={() => setPointed(link.to)}
              onBlur={() => setPointed(null)}
              className={({ isActive }) =>
                cn(
                  'relative inline-flex h-10 items-center rounded-full px-4 text-sm transition-colors duration-150',
                  isActive ? 'font-semibold text-ink' : 'text-ink-muted hover:text-ink',
                )
              }
            >
              {highlighted === link.to ? (
                // One element shared by all links: layoutId makes it glide between them.
                <m.span
                  layoutId="public-nav-highlight"
                  transition={spring.glide}
                  className="absolute inset-0 rounded-full bg-brand/15"
                />
              ) : null}
              <span className="relative">{link.label}</span>
              {current === link.to ? (
                // The current page gets a dot as well as bold text, not colour alone.
                <span
                  aria-hidden="true"
                  className="absolute bottom-1 left-1/2 size-1 -translate-x-1/2 rounded-full bg-leaf-ink"
                />
              ) : null}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
