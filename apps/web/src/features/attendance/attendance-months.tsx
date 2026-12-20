import { useState } from 'react';
import { attendanceMarked, type AttendanceOverview } from '@study-shack/shared';
import { cn } from '../../lib/cn.ts';
import { formatMonth, formatShortMonth } from '../../lib/dates.ts';
import { formatPercent } from '../../lib/format.ts';
import { AttendanceCountsRow } from './attendance-status.tsx';

type Month = AttendanceOverview['months'][number];

const hasMarks = (month: Month): boolean => attendanceMarked(month.counts) > 0;

// The attendance % of each month as a bar chart: one measure, so one colour.
//
// Every bar is a button. Pointing at it, tabbing to it or tapping it shows that month's
// figures in the line under the chart, so nothing here needs a mouse. The newest month
// with any marks is shown to begin with.
export function AttendanceMonths({ months }: { months: ReadonlyArray<Month> }) {
  const newest = [...months].reverse().find(hasMarks) ?? months.at(-1);
  const [chosen, setChosen] = useState<string | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const shownId = pointed ?? chosen ?? newest?.month;
  const shown = months.find((month) => month.month === shownId);

  return (
    <div className="grid gap-4">
      <div className="flex gap-3">
        {/* The scale. It is quiet on purpose: the bars are what is being read. */}
        <div
          aria-hidden="true"
          className="flex h-40 flex-col justify-between text-right text-xs text-ink-muted tabular-nums"
        >
          <span className="-translate-y-1/2">100%</span>
          <span>50%</span>
          <span className="translate-y-1/2">0%</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-40">
            <div aria-hidden="true" className="absolute inset-0 flex flex-col justify-between">
              <span className="border-t border-line" />
              <span className="border-t border-line" />
              <span className="border-t border-line" />
            </div>
            <ul className="relative flex h-full items-end gap-1 sm:gap-2">
              {months.map((month) => {
                const marked = hasMarks(month);
                const isShown = month.month === shownId;
                return (
                  <li key={month.month} className="flex h-full min-w-0 flex-1">
                    <button
                      type="button"
                      aria-pressed={month.month === (chosen ?? newest?.month)}
                      aria-label={
                        marked
                          ? `${formatMonth(month.month)}: ${formatPercent(month.percent)}`
                          : `${formatMonth(month.month)}: nothing marked`
                      }
                      onClick={() => setChosen(month.month)}
                      onFocus={() => setPointed(month.month)}
                      onBlur={() => setPointed(null)}
                      onPointerEnter={() => setPointed(month.month)}
                      onPointerLeave={() => setPointed(null)}
                      className="flex size-full items-end justify-center rounded-lg"
                    >
                      {marked && month.percent !== null ? (
                        <span
                          className={cn(
                            'w-full max-w-10 rounded-t bg-brand transition-opacity duration-150',
                            isShown ? 'opacity-100' : 'opacity-55',
                          )}
                          // A month at 0% still gets a sliver, so it does not look unmarked.
                          style={{ height: `${Math.max(month.percent, 2)}%` }}
                        />
                      ) : (
                        <span className="mb-1 size-1.5 rounded-full bg-ink-muted/50" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
          <ul aria-hidden="true" className="mt-2 flex gap-1 sm:gap-2">
            {months.map((month) => (
              <li
                key={month.month}
                className={cn(
                  'min-w-0 flex-1 truncate text-center text-xs',
                  month.month === shownId ? 'font-medium text-ink' : 'text-ink-muted',
                )}
              >
                {formatShortMonth(month.month)}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {shown ? (
        <div className="grid gap-2 rounded-control border border-line bg-surface-sunken p-4">
          <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <span className="font-medium text-ink">{formatMonth(shown.month)}</span>
            <span className="font-display text-heading font-semibold text-ink tabular-nums">
              {hasMarks(shown) ? formatPercent(shown.percent) : 'Nothing marked'}
            </span>
          </p>
          {hasMarks(shown) ? <AttendanceCountsRow counts={shown.counts} /> : null}
        </div>
      ) : null}

      {/* The same figures as a table, for people who use a screen reader. */}
      <table className="sr-only">
        <caption>Attendance month by month</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Attendance</th>
            <th scope="col">Present</th>
            <th scope="col">Late</th>
            <th scope="col">Absent</th>
            <th scope="col">Excused</th>
          </tr>
        </thead>
        <tbody>
          {months.map((month) => (
            <tr key={month.month}>
              <th scope="row">{formatMonth(month.month)}</th>
              <td>{hasMarks(month) ? formatPercent(month.percent) : 'Nothing marked'}</td>
              <td>{month.counts.present}</td>
              <td>{month.counts.late}</td>
              <td>{month.counts.absent}</td>
              <td>{month.counts.excused}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
