import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { cn } from '../../lib/cn.ts';
import {
  addDays,
  addMonths,
  formatDate,
  formatLongDate,
  formatMonthYear,
  isSameMonth,
  monthGrid,
  parseYmd,
  todayInIst,
  weekdayIndex,
} from '../../lib/dates.ts';
import { useDismiss } from '../../lib/use-dismiss.ts';
import { duration } from '../../motion/tokens.ts';
import {
  describedBy,
  FieldGlow,
  fieldBoxClasses,
  FieldMessage,
  floatedLabelClasses,
  floatingLabelClasses,
} from './field.tsx';

// The week starts on Sunday, as calendars in India do.
const WEEKDAYS = [
  ['Su', 'Sunday'],
  ['Mo', 'Monday'],
  ['Tu', 'Tuesday'],
  ['We', 'Wednesday'],
  ['Th', 'Thursday'],
  ['Fr', 'Friday'],
  ['Sa', 'Saturday'],
] as const;

interface DatePickerProps {
  label: string;
  // A calendar date as "YYYY-MM-DD", or '' when empty.
  value: string;
  onChange: (value: string) => void;
  // The earliest and latest dates that can be picked, as "YYYY-MM-DD".
  min?: string;
  max?: string;
  error?: string | undefined;
  hint?: string | undefined;
  disabled?: boolean;
  className?: string;
}

// A date field with a calendar popover, replacing the browser's date input.
// Keyboard in the calendar: arrows move by day and week, Home and End go to the
// ends of the week, Page Up and Page Down change month, Enter picks, Escape closes.
export function DatePicker({
  label,
  value,
  onChange,
  min,
  max,
  error,
  hint,
  disabled = false,
  className,
}: DatePickerProps) {
  const uid = useId();
  const labelId = `${uid}-label`;
  const valueId = `${uid}-value`;
  const ids = { errorId: `${uid}-error`, hintId: `${uid}-hint` };

  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const gridRef = useRef<HTMLTableElement>(null);
  const [open, setOpen] = useState(false);
  const today = todayInIst();
  // The day the keyboard is on. The calendar shows this day's month.
  const [focused, setFocused] = useState(today);

  const hasValue = parseYmd(value) !== null;

  const close = useCallback(() => setOpen(false), []);
  useDismiss(rootRef, open, close);

  // Move real keyboard focus onto the focused day whenever it changes.
  useEffect(() => {
    if (!open) return;
    gridRef.current?.querySelector<HTMLButtonElement>('[data-focused="true"]')?.focus();
  }, [open, focused]);

  const isDisabledDay = (ymd: string): boolean =>
    (min !== undefined && ymd < min) || (max !== undefined && ymd > max);

  const openCalendar = (): void => {
    setFocused(hasValue ? value : today);
    setOpen(true);
  };

  const closeAndReturnFocus = (): void => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const pick = (ymd: string): void => {
    if (isDisabledDay(ymd)) return;
    onChange(ymd);
    closeAndReturnFocus();
  };

  const handleGridKeyDown = (event: KeyboardEvent<HTMLTableElement>): void => {
    // The focused day's column: Sunday is 0, Saturday is 6.
    const weekday = weekdayIndex(focused);
    let next: string;
    switch (event.key) {
      case 'ArrowLeft':
        next = addDays(focused, -1);
        break;
      case 'ArrowRight':
        next = addDays(focused, 1);
        break;
      case 'ArrowUp':
        next = addDays(focused, -7);
        break;
      case 'ArrowDown':
        next = addDays(focused, 7);
        break;
      case 'Home':
        next = addDays(focused, -weekday);
        break;
      case 'End':
        next = addDays(focused, 6 - weekday);
        break;
      case 'PageUp':
        next = addMonths(focused, -1);
        break;
      case 'PageDown':
        next = addMonths(focused, 1);
        break;
      default:
        return;
    }
    event.preventDefault();
    setFocused(next);
  };

  return (
    <div ref={rootRef} className={cn('relative', className)}>
      <div className="relative">
        <button
          ref={triggerRef}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-labelledby={`${labelId} ${valueId}`}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy(ids, error, hint)}
          disabled={disabled}
          onClick={() => (open ? setOpen(false) : openCalendar())}
          className={cn(
            fieldBoxClasses,
            'peer relative z-10 flex items-center px-4 pt-5 pr-11 pb-1 text-left tabular-nums',
          )}
        >
          <span id={valueId}>{hasValue ? formatDate(value) : ''}</span>
        </button>
        <FieldGlow className="peer-focus:opacity-100" />
        <span
          id={labelId}
          className={cn(
            floatingLabelClasses,
            'z-20',
            (hasValue || open) && floatedLabelClasses,
            open && 'text-brand',
          )}
        >
          {label}
        </span>
        <Calendar
          aria-hidden="true"
          strokeWidth={1.5}
          className="pointer-events-none absolute top-1/2 right-4 z-20 size-4 -translate-y-1/2 text-ink-muted"
        />
      </div>

      <AnimatePresence>
        {open ? (
          <m.div
            role="dialog"
            aria-label={`Choose ${label.toLowerCase()}`}
            data-lenis-prevent
            initial={{ opacity: 0, y: -6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.98 }}
            transition={{ duration: duration.fast }}
            className="glass-strong absolute z-40 mt-2 w-[19rem] max-w-[calc(100vw-2rem)] origin-top rounded-control p-3 shadow-lift"
          >
            <div className="mb-2 flex items-center justify-between">
              <button
                type="button"
                aria-label="Previous month"
                onClick={() => setFocused(addMonths(focused, -1))}
                className="grid size-9 place-items-center rounded-full text-ink-muted transition-colors duration-150 hover:bg-brand/12 hover:text-ink"
              >
                <ChevronLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />
              </button>
              <p aria-live="polite" className="font-display text-sm font-medium text-ink">
                {formatMonthYear(focused)}
              </p>
              <button
                type="button"
                aria-label="Next month"
                onClick={() => setFocused(addMonths(focused, 1))}
                className="grid size-9 place-items-center rounded-full text-ink-muted transition-colors duration-150 hover:bg-brand/12 hover:text-ink"
              >
                <ChevronRight aria-hidden="true" className="size-4" strokeWidth={1.5} />
              </button>
            </div>

            <table
              ref={gridRef}
              role="grid"
              aria-label={formatMonthYear(focused)}
              onKeyDown={handleGridKeyDown}
              className="w-full table-fixed border-separate border-spacing-0.5 text-center text-sm"
            >
              <thead>
                <tr>
                  {WEEKDAYS.map(([short, long]) => (
                    <th
                      key={short}
                      scope="col"
                      abbr={long}
                      className="h-8 text-xs font-medium text-ink-muted"
                    >
                      {short}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {monthGrid(focused).map((week) => (
                  <tr key={week[0]}>
                    {week.map((day) => {
                      const isSelected = day === value;
                      const isFocused = day === focused;
                      const isToday = day === today;
                      const outside = !isSameMonth(day, focused);
                      return (
                        <td key={day} role="gridcell" aria-selected={isSelected} className="p-0">
                          <button
                            type="button"
                            data-focused={isFocused}
                            // Only the focused day is in the Tab order; arrows reach the rest.
                            tabIndex={isFocused ? 0 : -1}
                            aria-label={formatLongDate(day)}
                            aria-current={isToday ? 'date' : undefined}
                            disabled={isDisabledDay(day)}
                            onClick={() => pick(day)}
                            className={cn(
                              'relative grid size-9 w-full place-items-center rounded-xl tabular-nums transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-35',
                              isSelected
                                ? 'bg-brand font-semibold text-surface-base'
                                : 'text-ink hover:bg-brand/15',
                              outside && !isSelected && 'text-ink-muted',
                            )}
                          >
                            {Number(day.slice(8))}
                            {isToday ? (
                              // Today is marked with a dot as well as its label, not by colour alone.
                              <span
                                aria-hidden="true"
                                className={cn(
                                  'absolute bottom-1 size-1 rounded-full',
                                  isSelected ? 'bg-surface-base' : 'bg-leaf-ink',
                                )}
                              />
                            ) : null}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="mt-2 flex items-center justify-between border-t border-line pt-2">
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  closeAndReturnFocus();
                }}
                className="h-9 rounded-lg px-3 text-sm text-ink-muted transition-colors duration-150 hover:bg-brand/12 hover:text-ink"
              >
                Clear
              </button>
              <button
                type="button"
                disabled={isDisabledDay(today)}
                onClick={() => pick(today)}
                className="h-9 rounded-lg px-3 text-sm font-medium text-brand transition-colors duration-150 hover:bg-brand/12 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Today
              </button>
            </div>
          </m.div>
        ) : null}
      </AnimatePresence>

      <FieldMessage {...ids} error={error} hint={hint} />
    </div>
  );
}
