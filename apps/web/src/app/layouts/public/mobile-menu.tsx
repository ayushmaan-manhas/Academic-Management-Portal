import { ArrowUpRight, X } from 'lucide-react';
import * as m from 'motion/react-m';
import { useEffect } from 'react';
import { NavLink, useLocation } from 'react-router';
import { ButtonLink, Logo, ReduceMotionSwitch } from '../../../components/ui/index.ts';
import { publicNav } from '../../../content/site.ts';
import { useAccountLinks } from '../../../features/auth/use-account-links.ts';
import { cn } from '../../../lib/cn.ts';
import { useDialogElement } from '../../../lib/use-dialog.ts';
import { duration, ease } from '../../../motion/tokens.ts';

interface MobileMenuProps {
  open: boolean;
  onClose: () => void;
}

// The full-screen menu for phones and tablets. It is a native <dialog>, so focus
// stays inside it and Escape closes it. The links rise in one after another.
export function MobileMenu({ open, onClose }: MobileMenuProps) {
  const ref = useDialogElement(open);
  const { pathname } = useLocation();
  const account = useAccountLinks();

  // Close after a link is followed.
  useEffect(() => {
    onClose();
    // Only the path matters here; onClose is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  return (
    <dialog
      ref={ref}
      aria-label="Menu"
      onClose={onClose}
      data-lenis-prevent
      className="modal m-0 h-dvh max-h-none w-screen max-w-none overflow-hidden bg-surface-base p-0 text-ink"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-1/4 -right-1/3 size-[120vmin] rounded-full bg-[radial-gradient(closest-side,var(--color-backdrop-violet),transparent)]"
      />
      <div className="relative flex h-full flex-col overflow-y-auto px-5 pt-5 pb-8">
        <div className="flex items-center justify-between">
          <Logo />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="grid size-10 place-items-center rounded-full text-ink transition-colors duration-150 hover:bg-brand/12"
          >
            <X aria-hidden="true" className="size-5" strokeWidth={1.5} />
          </button>
        </div>

        <nav aria-label="Main" className="mt-10">
          <m.ul
            initial="closed"
            animate={open ? 'open' : 'closed'}
            variants={{
              open: { transition: { staggerChildren: 0.06, delayChildren: 0.08 } },
              closed: {},
            }}
            className="grid gap-1"
          >
            {publicNav.map((link) => (
              <m.li
                key={link.to}
                variants={{
                  open: {
                    opacity: 1,
                    y: 0,
                    transition: { duration: duration.reveal, ease: ease.outExpo },
                  },
                  closed: { opacity: 0, y: 24 },
                }}
              >
                <NavLink
                  to={link.to}
                  end={link.end ?? false}
                  className={({ isActive }) =>
                    cn(
                      'flex items-center justify-between rounded-control px-3 py-3 font-display text-2xl font-medium tracking-tight',
                      isActive ? 'text-aurora' : 'text-ink',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      {link.label}
                      {isActive ? (
                        <span className="font-body text-xs font-medium tracking-normal text-ink-muted">
                          You are here
                        </span>
                      ) : (
                        <ArrowUpRight
                          aria-hidden="true"
                          className="size-5 text-ink-muted"
                          strokeWidth={1.5}
                        />
                      )}
                    </>
                  )}
                </NavLink>
              </m.li>
            ))}
          </m.ul>
        </nav>

        <div className="mt-auto grid gap-3 pt-10">
          <ButtonLink to={account.primary.to} size="lg" fullWidth>
            {account.primary.label}
          </ButtonLink>
          {account.secondary ? (
            <ButtonLink to={account.secondary.to} variant="secondary" size="lg" fullWidth>
              {account.secondary.label}
            </ButtonLink>
          ) : null}
          <ReduceMotionSwitch className="mt-4" />
        </div>
      </div>
    </dialog>
  );
}
