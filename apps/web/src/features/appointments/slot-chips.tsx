import { Check } from 'lucide-react';
import { useId } from 'react';
import type { Slot } from '@study-shack/shared';
import { cn } from '../../lib/cn.ts';
import { formatTime, hourInIst } from '../../lib/dates.ts';

interface SlotChipsProps {
  slots: ReadonlyArray<Slot>;
  // The chosen slot's startAt, or '' when none is chosen.
  value: string;
  onChange: (startAt: string) => void;
  error?: string | undefined;
  className?: string;
}

const PARTS = ['Morning', 'Afternoon', 'Evening'] as const;

function partOf(slot: Slot): (typeof PARTS)[number] {
  const hour = hourInIst(new Date(slot.startAt));
  if (hour < 12) return 'Morning';
  return hour < 17 ? 'Afternoon' : 'Evening';
}

// The free times on one day, as pills grouped by morning, afternoon and evening.
// They are radio buttons underneath, so the arrow keys move between times. The pills
// rise in one after another when the day changes; under reduced motion they just appear.
export function SlotChips({ slots, value, onChange, error, className }: SlotChipsProps) {
  const name = useId();
  const errorId = `${name}-error`;

  return (
    <fieldset
      className={cn('min-w-0', className)}
      aria-describedby={error ? errorId : undefined}
      aria-invalid={error ? true : undefined}
    >
      <legend className="sr-only">Choose a time</legend>
      <div className="grid gap-4">
        {PARTS.map((part) => {
          const inPart = slots.filter((slot) => partOf(slot) === part);
          if (inPart.length === 0) return null;
          return (
            <div key={part}>
              <p className="text-xs font-medium tracking-wider text-ink-muted uppercase">{part}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {inPart.map((slot, index) => {
                  const selected = slot.startAt === value;
                  return (
                    <label
                      key={slot.startAt}
                      style={{ animationDelay: `${Math.min(index, 8) * 30}ms` }}
                      className={cn(
                        'inline-flex min-h-11 animate-rise cursor-pointer items-center gap-1.5 rounded-full border px-4 text-sm font-medium',
                        'transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand',
                        selected
                          ? 'border-transparent bg-leaf text-on-leaf'
                          : 'border-line bg-glass text-ink hover:border-brand/50',
                      )}
                    >
                      <input
                        type="radio"
                        name={name}
                        value={slot.startAt}
                        checked={selected}
                        onChange={() => onChange(slot.startAt)}
                        className="sr-only"
                      />
                      {selected ? (
                        <Check aria-hidden="true" className="size-4" strokeWidth={2} />
                      ) : null}
                      {formatTime(slot.startAt)}
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      {error ? (
        <p id={errorId} role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
    </fieldset>
  );
}
