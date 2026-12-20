import { useEffect, useId, useRef } from 'react';
import type { SlotDay } from '@study-shack/shared';
import { cn } from '../../lib/cn.ts';
import { dayParts, formatLongDate } from '../../lib/dates.ts';

interface DateStripProps {
  days: ReadonlyArray<SlotDay>;
  // The chosen day as "YYYY-MM-DD", or '' when none is chosen yet.
  value: string;
  onChange: (date: string) => void;
  className?: string;
}

function dayNote(day: SlotDay): string {
  if (day.blockedReason) return 'Closed';
  if (day.slots.length === 0) return 'No times';
  return day.slots.length === 1 ? '1 time' : `${day.slots.length} times`;
}

// A row of days to swipe through, one tile per day in the booking window.
//
// Underneath the tiles are radio buttons, so the arrow keys move from day to day and a
// screen reader says "Saturday 12 December, 4 times, 3 of 31". A day with nothing free
// is still shown, greyed out and skipped by the keyboard, so the row reads as a calendar
// and it is plain which days are full. The chosen tile says so with a mark, not only a colour.
export function DateStrip({ days, value, onChange, className }: DateStripProps) {
  const name = useId();
  const chosen = useRef<HTMLLabelElement>(null);

  // Keep the chosen day in view when it changes from outside (for example the first
  // free day being picked as the page opens).
  useEffect(() => {
    chosen.current?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [value]);

  return (
    <fieldset className={cn('min-w-0', className)}>
      <legend className="sr-only">Choose a day</legend>
      <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pt-1 pb-3">
        {days.map((day) => {
          const parts = dayParts(day.date);
          const free = day.slots.length > 0;
          const selected = day.date === value;
          const note = dayNote(day);
          return (
            <label
              key={day.date}
              ref={selected ? chosen : undefined}
              className={cn(
                'relative grid w-18 shrink-0 snap-start justify-items-center rounded-control border px-2 py-2.5 text-center',
                'transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand',
                free ? 'cursor-pointer' : 'cursor-not-allowed opacity-50',
                selected
                  ? 'border-brand bg-brand/18 text-ink'
                  : 'border-line bg-glass text-ink-muted',
                free && !selected && 'hover:border-brand/50 hover:text-ink',
              )}
            >
              <input
                type="radio"
                name={name}
                value={day.date}
                checked={selected}
                disabled={!free}
                onChange={() => onChange(day.date)}
                aria-label={`${formatLongDate(day.date)}, ${
                  day.blockedReason ? `closed: ${day.blockedReason}` : note.toLowerCase()
                }`}
                className="sr-only"
              />
              <span aria-hidden="true" className="text-xs font-medium tracking-wide uppercase">
                {parts.weekday}
              </span>
              <span
                aria-hidden="true"
                className="font-display text-heading leading-tight font-medium text-ink"
              >
                {parts.day}
              </span>
              <span aria-hidden="true" className="text-xs">
                {parts.month}
              </span>
              <span
                aria-hidden="true"
                // On the chosen tile's tinted background the green is too faint to read.
                className={cn(
                  'mt-1.5 text-[0.6875rem] leading-none',
                  free && (selected ? 'font-medium text-ink' : 'text-leaf-ink'),
                )}
              >
                {note}
              </span>
              {selected ? (
                <span
                  aria-hidden="true"
                  className="absolute -bottom-1 h-1.5 w-6 animate-rise rounded-full bg-brand"
                />
              ) : null}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
