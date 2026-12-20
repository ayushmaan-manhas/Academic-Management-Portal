import { CalendarCheck, ChevronLeft, ChevronRight, CircleCheck, Hourglass } from 'lucide-react';
import type { AppointmentCalendarDay } from '@study-shack/shared';
import { Button, Notice, Skeleton, SkeletonGroup } from '../../../components/ui/index.ts';
import { useAppointmentCalendar } from '../../../features/appointments/appointment-queries.ts';
import { cn } from '../../../lib/cn.ts';
import {
  addMonths,
  formatLongDate,
  formatMonthYear,
  isSameMonth,
  monthGrid,
  parseYmd,
  todayInIst,
} from '../../../lib/dates.ts';

interface AppointmentCalendarProps {
  // Any date in the month on show, as "YYYY-MM-DD".
  month: string;
  onMonthChange: (month: string) => void;
  // '' means every branch.
  branchId: string;
  onPickDay: (date: string) => void;
}

// Sunday first, as calendars are in India.
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

const plural = (count: number, word: string): string => `${count} ${word}`;

function dayLabel(date: string, counts: AppointmentCalendarDay | undefined): string {
  if (!counts) return `${formatLongDate(date)}, no bookings`;
  return `${formatLongDate(date)}: ${[
    plural(counts.pending, 'waiting'),
    plural(counts.confirmed, 'confirmed'),
    plural(counts.closed, 'finished or cancelled'),
  ].join(', ')}`;
}

// One number with its icon. The icon, not the colour, says which count it is.
function Count({
  value,
  icon: Icon,
  className,
}: {
  value: number;
  icon: typeof Hourglass;
  className: string;
}) {
  if (value === 0) return null;
  return (
    <span className={cn('inline-flex items-center gap-0.5 text-xs font-medium', className)}>
      <Icon aria-hidden="true" className="size-3" strokeWidth={2} />
      {value}
    </span>
  );
}

// A month of bookings at a glance. Each day shows how many are waiting, confirmed and
// finished, and opens that day's list when pressed.
export function AppointmentCalendar({
  month,
  onMonthChange,
  branchId,
  onPickDay,
}: AppointmentCalendarProps) {
  const weeks = monthGrid(month);
  const from = weeks[0]?.[0] ?? month;
  const to = weeks.at(-1)?.at(-1) ?? month;
  const calendar = useAppointmentCalendar(from, to, branchId);
  const today = todayInIst();
  const byDate = new Map((calendar.data ?? []).map((day) => [day.date, day]));

  return (
    <section aria-label="Bookings by day" className="glass rounded-card p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-display text-heading font-medium text-ink" aria-live="polite">
          {formatMonthYear(month)}
        </h3>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => onMonthChange(today)}
            disabled={isSameMonth(month, today)}
          >
            Today
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Previous month"
            onClick={() => onMonthChange(addMonths(month, -1))}
          >
            <ChevronLeft aria-hidden="true" className="size-5" strokeWidth={1.5} />
          </Button>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Next month"
            onClick={() => onMonthChange(addMonths(month, 1))}
          >
            <ChevronRight aria-hidden="true" className="size-5" strokeWidth={1.5} />
          </Button>
        </div>
      </div>

      {calendar.isError ? (
        <Notice
          tone="danger"
          className="mt-4"
          action={
            <Button variant="secondary" size="sm" onClick={() => void calendar.refetch()}>
              Try again
            </Button>
          }
        >
          The calendar could not load.
        </Notice>
      ) : calendar.isPending ? (
        <SkeletonGroup label="Loading the calendar" className="mt-4">
          <Skeleton className="h-96 rounded-control" />
        </SkeletonGroup>
      ) : (
        <>
          <div
            aria-hidden="true"
            className="mt-4 grid grid-cols-7 gap-1 text-center text-xs font-medium tracking-wide text-ink-muted uppercase"
          >
            {WEEKDAYS.map((name) => (
              <span key={name} className="py-1">
                {name}
              </span>
            ))}
          </div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {weeks.flat().map((date) => {
              const counts = byDate.get(date);
              const inMonth = isSameMonth(date, month);
              const isToday = date === today;
              return (
                <button
                  key={date}
                  type="button"
                  onClick={() => onPickDay(date)}
                  aria-label={dayLabel(date, counts)}
                  aria-current={isToday ? 'date' : undefined}
                  className={cn(
                    'flex min-h-16 flex-col items-center gap-1 rounded-control border px-0.5 py-1.5 text-sm sm:min-h-20',
                    'transition-colors duration-150 hover:border-brand/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand',
                    counts ? 'border-line bg-glass' : 'border-transparent',
                    inMonth ? 'text-ink' : 'text-ink-muted opacity-60',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-7 place-items-center rounded-full font-medium',
                      isToday && 'bg-brand/18 ring-1 ring-brand',
                    )}
                  >
                    {parseYmd(date)?.getUTCDate()}
                  </span>
                  {counts ? (
                    <span className="flex flex-wrap justify-center gap-x-1.5 gap-y-0.5">
                      <Count value={counts.pending} icon={Hourglass} className="text-warning" />
                      <Count
                        value={counts.confirmed}
                        icon={CalendarCheck}
                        className="text-success"
                      />
                      <Count value={counts.closed} icon={CircleCheck} className="text-ink-muted" />
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <ul className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-muted">
            <li className="inline-flex items-center gap-1.5">
              <Hourglass aria-hidden="true" className="size-3.5 text-warning" strokeWidth={2} />
              Waiting for you
            </li>
            <li className="inline-flex items-center gap-1.5">
              <CalendarCheck aria-hidden="true" className="size-3.5 text-success" strokeWidth={2} />
              Confirmed
            </li>
            <li className="inline-flex items-center gap-1.5">
              <CircleCheck aria-hidden="true" className="size-3.5" strokeWidth={2} />
              Finished or cancelled
            </li>
          </ul>
        </>
      )}
    </section>
  );
}
