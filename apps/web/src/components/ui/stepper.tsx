import { Check } from 'lucide-react';
import { cn } from '../../lib/cn.ts';

interface StepperProps {
  // The name of each step, in order.
  steps: ReadonlyArray<string>;
  // The step the user is on, counting from 0.
  current: number;
  // Shows the numbered circles only, with one "Step 2 of 5" line under them, at every
  // width. For narrow places, or many steps, where the names would not fit in a row.
  compact?: boolean;
  className?: string;
}

// Shows progress through a multi-step form. The line between steps fills as steps
// are completed. On phones the step names are replaced by one "Step 2 of 4" line.
export function Stepper({ steps, current, compact = false, className }: StepperProps) {
  return (
    <div className={className}>
      <ol className="flex items-center">
        {steps.map((step, index) => {
          const isDone = index < current;
          const isCurrent = index === current;
          const isLast = index === steps.length - 1;
          return (
            <li
              key={step}
              aria-current={isCurrent ? 'step' : undefined}
              className={cn('flex items-center', !isLast && 'flex-1')}
            >
              <span
                className={cn(
                  'relative grid shrink-0 place-items-center rounded-full border text-sm font-semibold tabular-nums transition-colors duration-300',
                  // Compact circles and gaps are smaller: five steps fit a 320 px phone.
                  compact ? 'size-8' : 'size-9',
                  isDone && 'border-brand bg-brand text-surface-base',
                  isCurrent && 'border-brand text-brand',
                  !isDone && !isCurrent && 'border-ink-muted/50 text-ink-muted',
                )}
              >
                {isCurrent ? (
                  <span aria-hidden="true" className="absolute inset-0 rounded-full shadow-glow" />
                ) : null}
                {isDone ? (
                  <Check aria-hidden="true" className="size-4" strokeWidth={3} />
                ) : (
                  <span aria-hidden="true">{index + 1}</span>
                )}
              </span>
              <span
                className={cn(
                  // Hidden from view on phones, but still read by screen readers.
                  'sr-only text-sm',
                  !compact && 'sm:not-sr-only sm:ml-3 sm:whitespace-nowrap',
                  isCurrent ? 'font-medium text-ink' : 'text-ink-muted',
                )}
              >
                <span className="sr-only">
                  {isDone ? 'Completed: ' : isCurrent ? 'Current step: ' : 'Not started: '}
                </span>
                {step}
              </span>
              {!isLast ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    'relative h-0.5 flex-1 overflow-hidden rounded-full bg-line',
                    compact ? 'mx-1.5 min-w-2 sm:mx-3' : 'mx-3 min-w-4',
                  )}
                >
                  <span
                    className={cn(
                      'bg-aurora absolute inset-0 origin-left transition-[scale] duration-300 ease-out-expo',
                      isDone ? 'scale-x-100' : 'scale-x-0',
                    )}
                  />
                </span>
              ) : null}
            </li>
          );
        })}
      </ol>
      <p aria-hidden="true" className={cn('mt-3 text-sm text-ink-muted', !compact && 'sm:hidden')}>
        Step {Math.min(current + 1, steps.length)} of {steps.length}:{' '}
        <span className="font-medium text-ink">{steps[current] ?? ''}</span>
      </p>
    </div>
  );
}
