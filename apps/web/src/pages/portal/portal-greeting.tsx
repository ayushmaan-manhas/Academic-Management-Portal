import type { ReactNode } from 'react';
import { formatLongDate, greetingFor, todayInIst } from '../../lib/dates.ts';

interface PortalGreetingProps {
  name: string;
  children?: ReactNode;
}

// The top of a dashboard: a greeting that follows the time of day in India, and today's date.
export function PortalGreeting({ name, children }: PortalGreetingProps) {
  const firstName = name.trim().split(/\s+/)[0] ?? name;

  return (
    <header>
      <p className="text-sm text-ink-muted">{formatLongDate(todayInIst())}</p>
      <h2 className="mt-1 font-display text-title font-semibold text-ink">
        {greetingFor()}, <span className="text-aurora">{firstName}</span>
      </h2>
      {children ? <p className="mt-3 max-w-2xl leading-7 text-ink-muted">{children}</p> : null}
    </header>
  );
}
