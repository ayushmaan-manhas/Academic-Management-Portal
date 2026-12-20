import { ArrowLeft } from 'lucide-react';
import { Link, useMatches } from 'react-router';
import { Logo, ThemeToggle } from '../../../components/ui/index.ts';
import { site } from '../../../content/site.ts';
import { cn } from '../../../lib/cn.ts';
import { PageTransition } from '../../../motion/page-transition.tsx';
import { AuroraBackdrop } from '../aurora-backdrop.tsx';
import { AuthScene } from './auth-scene.tsx';

// The frame for Sign in, Register, Forgot password and Reset password.
// - 1024 px and up: a split screen. The animated scene is on the left, the form on the right.
// - Below that: the scene becomes a short header above the form.
export function AuthLayout() {
  // A route can ask for a wider column with `handle: { wide: true }` (the register
  // wizard). A wide page also starts at the top: its height changes from step to step,
  // and a centred card would jump up and down.
  const wide = useMatches().some(
    (match) => (match.handle as { wide?: boolean } | undefined)?.wide === true,
  );

  return (
    <div className="relative isolate grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <AuroraBackdrop />

      <aside className="relative h-44 sm:h-52 lg:sticky lg:top-0 lg:h-dvh lg:p-3">
        <div className="h-full overflow-hidden lg:rounded-card lg:border lg:border-line">
          <AuthScene>
            <div className="flex h-full flex-col justify-between p-5 lg:p-10">
              <Logo />
              <div className="hidden max-w-md lg:block">
                <p className="font-display text-title font-semibold text-ink">
                  Your classes, <span className="text-aurora">in one place.</span>
                </p>
                <p className="mt-4 text-base leading-7 text-ink-muted">
                  Attendance, study material, fees and messages from your teacher, for students and
                  parents of {site.name}.
                </p>
              </div>
            </div>
          </AuthScene>
        </div>
      </aside>

      <div className="flex flex-col px-4 pb-10 sm:px-8">
        <div className="flex h-16 items-center justify-between">
          <Link
            to="/"
            className="inline-flex h-10 items-center gap-2 rounded-full px-3 text-sm text-ink-muted transition-colors duration-150 hover:bg-brand/12 hover:text-ink"
          >
            <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />
            Back to the website
          </Link>
          <ThemeToggle />
        </div>

        <main
          id="main"
          className={cn(
            'flex flex-1 items-start justify-center pt-6',
            wide ? 'lg:pt-10' : 'lg:items-center lg:pt-0',
          )}
        >
          <div className={cn('w-full', wide ? 'max-w-xl' : 'max-w-md')}>
            <PageTransition />
          </div>
        </main>
      </div>
    </div>
  );
}
