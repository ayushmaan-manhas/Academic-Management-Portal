import { Check, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';

export type TimelineState = 'done' | 'current' | 'upcoming' | 'problem';

export interface TimelineStep {
  id: string;
  title: string;
  // A line under the title: when it happened, or what happens next.
  detail?: ReactNode;
  state: TimelineState;
}

interface TimelineProps {
  // What the steps describe, for screen readers: "Payment progress".
  label: string;
  steps: ReadonlyArray<TimelineStep>;
  className?: string;
}

// Said before each title to screen readers, so the state is never colour alone.
const STATE_WORDS: Record<TimelineState, string> = {
  done: 'Done',
  current: 'Now',
  upcoming: 'Not yet',
  problem: 'Problem',
};

function Marker({ state }: { state: TimelineState }) {
  if (state === 'done') {
    return (
      <span className="grid size-7 animate-pop place-items-center rounded-full bg-brand text-surface-base">
        <Check aria-hidden="true" className="size-4" strokeWidth={2.5} />
      </span>
    );
  }
  if (state === 'problem') {
    return (
      <span className="grid size-7 animate-pop place-items-center rounded-full bg-danger text-surface-base">
        <X aria-hidden="true" className="size-4" strokeWidth={2.5} />
      </span>
    );
  }
  if (state === 'current') {
    return (
      <span className="relative grid size-7 place-items-center rounded-full border-2 border-brand">
        <span
          aria-hidden="true"
          className="absolute inset-0 animate-pulse-ring rounded-full border border-brand"
        />
        <span className="size-2.5 rounded-full bg-brand" />
      </span>
    );
  }
  return <span className="block size-7 rounded-full border-2 border-dashed border-ink-muted/50" />;
}

// The steps something goes through, top to bottom: a tick for what is done, a pulsing
// ring for where it is now, and a dashed circle for what is still to come. When the
// data changes (a payment is verified), the new tick pops in.
export function Timeline({ label, steps, className }: TimelineProps) {
  return (
    <ol aria-label={label} className={cn('grid', className)}>
      {steps.map((step, index) => {
        const isLast = index === steps.length - 1;
        return (
          <li key={step.id} className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-4">
            <div className="flex flex-col items-center">
              {/* The key makes a marker that changes state a new element, so it animates in. */}
              <Marker key={step.state} state={step.state} />
              {isLast ? null : (
                <span
                  aria-hidden="true"
                  className={cn(
                    'my-1 w-0.5 flex-1 rounded-full',
                    step.state === 'done' ? 'bg-brand' : 'bg-line',
                  )}
                />
              )}
            </div>
            <div className={cn('min-w-0 pt-0.5', isLast ? '' : 'pb-6')}>
              <p
                className={cn(
                  'font-medium break-words',
                  step.state === 'upcoming' ? 'text-ink-muted' : 'text-ink',
                )}
              >
                <span className="sr-only">{STATE_WORDS[step.state]}: </span>
                {step.title}
              </p>
              {step.detail ? (
                <div className="mt-0.5 text-sm leading-6 break-words text-ink-muted">
                  {step.detail}
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
