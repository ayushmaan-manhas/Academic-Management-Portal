import { ChevronDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import { ATTENDANCE_STATUS_LABELS, type AttendanceDay } from '@study-shack/shared';
import { Button } from '../../components/ui/index.ts';
import { cn } from '../../lib/cn.ts';
import {
  addMonths,
  formatLongDate,
  formatMonth,
  isSameMonth,
  monthGrid,
  todayInIst,
} from '../../lib/dates.ts';
import { ATTENDANCE_STYLE, AttendanceStatusLabel } from './attendance-status.tsx';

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

// On a phone the two newest months show first; the rest wait behind a button.
const MONTHS_ON_A_PHONE = 2;

// Every month from `to` back to `from`, newest first, as "2026-12".
function monthsBack(from: string, to: string): string[] {
  const months: string[] = [];
  let cursor = `${to.slice(0, 7)}-01`;
  const first = from.slice(0, 7);
  // 24 is far more than a range ever holds; it only stops a bad range from looping.
  for (let guard = 0; guard < 24 && cursor.slice(0, 7) >= first; guard += 1) {
    months.push(cursor.slice(0, 7));
    cursor = addMonths(cursor, -1);
  }
  return months;
}

interface MonthProps {
  month: string;
  byDate: ReadonlyMap<string, AttendanceDay>;
  shownDate: string | undefined;
  chosenDate: string | undefined;
  today: string;
  onChoose: (date: string) => void;
  onPoint: (date: string | null) => void;
}

function MonthGrid({ month, byDate, shownDate, chosenDate, today, onChoose, onPoint }: MonthProps) {
  const first = `${month}-01`;
  // Six rows are built; a row that lies wholly in the next month is dropped.
  const weeks = monthGrid(first).filter((week) => week.some((day) => isSameMonth(day, first)));

  return (
    <table className="w-full table-fixed border-separate border-spacing-1">
      <caption className="pb-2 text-left font-medium text-ink">{formatMonth(month)}</caption>
      <thead>
        <tr>
          {WEEKDAYS.map(([short, long]) => (
            <th
              key={short}
              scope="col"
              abbr={long}
              className="h-7 text-xs font-medium text-ink-muted"
            >
              {short}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {weeks.map((week) => (
          <tr key={week[0]}>
            {week.map((day) => {
              if (!isSameMonth(day, first)) return <td key={day} aria-hidden="true" />;
              const marked = byDate.get(day);
              const number = Number(day.slice(8));
              if (!marked) {
                return (
                  <td key={day} className="p-0">
                    <span
                      className={cn(
                        'grid aspect-square place-items-center rounded-lg text-sm tabular-nums',
                        day > today ? 'text-ink-muted/50' : 'text-ink-muted',
                        day === today && 'border border-line',
                      )}
                    >
                      {number}
                    </span>
                  </td>
                );
              }
              const style = ATTENDANCE_STYLE[marked.status];
              const Icon = style.icon;
              return (
                <td key={day} className="p-0">
                  <button
                    type="button"
                    aria-pressed={day === chosenDate}
                    aria-label={`${formatLongDate(day)}: ${ATTENDANCE_STATUS_LABELS[marked.status]}`}
                    onClick={() => onChoose(day)}
                    onFocus={() => onPoint(day)}
                    onBlur={() => onPoint(null)}
                    onPointerEnter={() => onPoint(day)}
                    onPointerLeave={() => onPoint(null)}
                    className={cn(
                      'grid aspect-square w-full place-items-center rounded-lg border text-sm text-ink tabular-nums transition-transform duration-150 ease-out-expo hover:scale-105',
                      style.tint,
                      day === shownDate && 'ring-2 ring-brand',
                    )}
                  >
                    <span className="grid justify-items-center leading-none">
                      {number}
                      <Icon
                        aria-hidden="true"
                        className={cn('mt-0.5 size-3', style.ink)}
                        strokeWidth={3}
                      />
                    </span>
                  </button>
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

interface AttendanceCalendarProps {
  days: ReadonlyArray<AttendanceDay>;
  // The range the days were fetched for, as "YYYY-MM-DD".
  from: string;
  to: string;
}

// A calendar of each month, with a coloured square for every marked day. Pointing at a
// day, tabbing to it or tapping it shows its classes underneath. Each square carries the
// status's own shape as well as its colour.
export function AttendanceCalendar({ days, from, to }: AttendanceCalendarProps) {
  const byDate = useMemo(() => new Map(days.map((day) => [day.date, day])), [days]);
  const months = useMemo(() => monthsBack(from, to), [from, to]);
  const today = todayInIst();
  const [chosen, setChosen] = useState<string | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const chosenDate = chosen ?? days.at(-1)?.date;
  const shownDate = pointed ?? chosenDate;
  const shown = shownDate ? byDate.get(shownDate) : undefined;

  return (
    <div className="grid gap-5">
      <div className="grid gap-x-8 gap-y-6 md:grid-cols-2 xl:grid-cols-3">
        {months.map((month, index) => (
          <div
            key={month}
            className={cn(index >= MONTHS_ON_A_PHONE && !showAll && 'hidden md:block')}
          >
            <MonthGrid
              month={month}
              byDate={byDate}
              shownDate={shownDate}
              chosenDate={chosenDate}
              today={today}
              onChoose={setChosen}
              onPoint={setPointed}
            />
          </div>
        ))}
      </div>

      {months.length > MONTHS_ON_A_PHONE && !showAll ? (
        <Button
          variant="ghost"
          size="sm"
          className="justify-self-start md:hidden"
          onClick={() => setShowAll(true)}
          rightIcon={<ChevronDown aria-hidden="true" className="size-4" strokeWidth={1.5} />}
        >
          Show earlier months
        </Button>
      ) : null}

      <div
        aria-live="polite"
        className="min-h-24 rounded-control border border-line bg-surface-sunken p-4"
      >
        {shown ? (
          <>
            <p className="font-medium text-ink">{formatLongDate(shown.date)}</p>
            <ul className="mt-2 grid gap-2 text-sm">
              {shown.marks.map((mark) => (
                <li
                  key={mark.courseId}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1"
                >
                  <span className="min-w-0 break-words text-ink-muted">{mark.courseName}</span>
                  <AttendanceStatusLabel status={mark.status} />
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-sm text-ink-muted">
            Choose a coloured day to see how each class went.
          </p>
        )}
      </div>
    </div>
  );
}
