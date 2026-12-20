import { Inbox, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';

interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: LucideIcon;
  // The next step, usually a Button. Every empty and error state should offer one.
  action?: ReactNode;
  // "danger" is for errors: the icon and ring turn red.
  tone?: 'neutral' | 'danger';
  // The title's heading level. Use 1 when the state is all the page shows, so the page
  // still has a main heading.
  headingLevel?: 1 | 2 | 3;
  className?: string;
}

const HEADINGS = { 1: 'h1', 2: 'h2', 3: 'h3' } as const;

// The designed "nothing here" and "something went wrong" state for lists and pages:
// a floating icon inside a pulsing ring, a message, and a next step.
export function EmptyState({
  title,
  description,
  icon: Icon = Inbox,
  action,
  tone = 'neutral',
  headingLevel = 3,
  className,
}: EmptyStateProps) {
  const isDanger = tone === 'danger';
  const Heading = HEADINGS[headingLevel];

  return (
    <div
      role={isDanger ? 'alert' : undefined}
      className={cn('flex flex-col items-center px-6 py-12 text-center', className)}
    >
      <div className="relative mb-6 grid size-20 place-items-center">
        <span
          aria-hidden="true"
          className={cn(
            'absolute inset-0 animate-pulse-ring rounded-full border',
            isDanger ? 'border-danger' : 'border-brand',
          )}
        />
        <span
          className={cn(
            'glass grid size-16 animate-float place-items-center rounded-full',
            isDanger ? 'text-danger' : 'text-brand',
          )}
        >
          <Icon aria-hidden="true" className="size-7" strokeWidth={1.5} />
        </span>
      </div>
      <Heading className="font-display text-lg font-medium text-ink">{title}</Heading>
      {description ? (
        <p className="mt-2 max-w-sm text-sm leading-6 text-ink-muted">{description}</p>
      ) : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}
