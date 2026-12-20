import { useState } from 'react';
import { formatFeePeriod, type FeeMonth } from '@study-shack/shared';
import { cn } from '../../lib/cn.ts';
import { formatShortMonth } from '../../lib/dates.ts';
import { formatInr, formatInrShort, formatNumber } from '../../lib/format.ts';

// The top of the scale: the first round amount at or above the largest month, so the
// three lines of the scale read as round figures (₹0, ₹25K, ₹50K).
const ROUND_STEPS = [1, 2, 3, 4, 5, 6, 8, 10];
function scaleTop(paise: number): number {
  if (paise <= 0) return 100_00;
  const rupees = paise / 100;
  const power = 10 ** Math.floor(Math.log10(rupees));
  const step = ROUND_STEPS.find((candidate) => candidate * power >= rupees) ?? 10;
  return step * power * 100;
}

const SERIES = {
  collected: {
    label: 'Collected',
    // Money that has come in is a filled block.
    swatch: 'bg-brand',
  },
  outstanding: {
    label: 'Still open',
    // Money not in yet is an outline, so the two differ by shape as well as by colour.
    swatch: 'border-2 border-chart-leaf bg-chart-leaf/20',
  },
} as const;

function Legend() {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-ink-muted">
      {(['collected', 'outstanding'] as const).map((key) => (
        <li key={key} className="flex items-center gap-2">
          <span aria-hidden="true" className={cn('size-3 rounded-xs', SERIES[key].swatch)} />
          {SERIES[key].label}
        </li>
      ))}
    </ul>
  );
}

const feeCount = (count: number): string => (count === 1 ? '1 fee' : `${formatNumber(count)} fees`);

// Fees month by month as stacked bars: what was collected, with what is still open on
// top of it. The whole bar is what was asked for.
//
// Every bar is a button. Pointing at it, tabbing to it or tapping it shows that month's
// figures under the chart, so nothing here needs a mouse. The newest month is shown to
// begin with.
export function FeeMonthsChart({ months }: { months: ReadonlyArray<FeeMonth> }) {
  const newest = months.at(-1);
  const [chosen, setChosen] = useState<string | null>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  const shownId = pointed ?? chosen ?? newest?.month;
  const shown = months.find((month) => month.month === shownId);
  const top = scaleTop(Math.max(0, ...months.map((month) => month.billed)));

  return (
    <div className="grid gap-4">
      <Legend />

      <div className="flex gap-3">
        {/* The scale. It is quiet on purpose: the bars are what is being read. */}
        <div
          aria-hidden="true"
          className="flex h-48 flex-col justify-between text-right text-xs text-ink-muted tabular-nums"
        >
          <span className="-translate-y-1/2">{formatInrShort(top)}</span>
          <span>{formatInrShort(top / 2)}</span>
          <span className="translate-y-1/2">{formatInrShort(0)}</span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="relative h-48">
            <div aria-hidden="true" className="absolute inset-0 flex flex-col justify-between">
              <span className="border-t border-line" />
              <span className="border-t border-line" />
              <span className="border-t border-line" />
            </div>
            <ul className="relative flex h-full items-end gap-0.5 sm:gap-1.5">
              {months.map((month, index) => (
                <li key={month.month} className="flex h-full min-w-0 flex-1">
                  <button
                    type="button"
                    aria-pressed={month.month === (chosen ?? newest?.month)}
                    aria-label={
                      month.billed === 0
                        ? `${formatFeePeriod(month.month)}: no fees`
                        : `${formatFeePeriod(month.month)}: ${formatInr(month.collected)} collected, ${formatInr(month.outstanding)} still open`
                    }
                    onClick={() => setChosen(month.month)}
                    onFocus={() => setPointed(month.month)}
                    onBlur={() => setPointed(null)}
                    onPointerEnter={() => setPointed(month.month)}
                    onPointerLeave={() => setPointed(null)}
                    className={cn(
                      'flex size-full items-end justify-center rounded-t-lg transition-colors duration-150',
                      month.month === shownId && 'bg-brand/10',
                    )}
                  >
                    {month.billed === 0 ? (
                      <span className="mb-1 size-1.5 rounded-full bg-ink-muted/50" />
                    ) : (
                      <span
                        className="flex w-full max-w-9 origin-bottom animate-grow flex-col gap-0.5"
                        style={{
                          // A month with very little still gets a sliver.
                          height: `${Math.max((month.billed / top) * 100, 3)}%`,
                          animationDelay: `${index * 35}ms`,
                        }}
                      >
                        {month.outstanding > 0 ? (
                          <span
                            className={cn('min-h-1 rounded-t', SERIES.outstanding.swatch)}
                            style={{ flexGrow: month.outstanding, flexBasis: 0 }}
                          />
                        ) : null}
                        {month.collected > 0 ? (
                          <span
                            className={cn(
                              'min-h-1',
                              SERIES.collected.swatch,
                              month.outstanding === 0 && 'rounded-t',
                            )}
                            style={{ flexGrow: month.collected, flexBasis: 0 }}
                          />
                        ) : null}
                      </span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <ul aria-hidden="true" className="mt-2 flex gap-0.5 sm:gap-1.5">
            {months.map((month) => {
              const name = formatShortMonth(month.month);
              return (
                <li
                  key={month.month}
                  className={cn(
                    'min-w-0 flex-1 text-center text-xs',
                    month.month === shownId ? 'font-medium text-ink' : 'text-ink-muted',
                  )}
                >
                  {/* Twelve names do not fit across a phone, so it gets the first letters. */}
                  <span className="sm:hidden">{name.slice(0, 1)}</span>
                  <span className="hidden sm:inline">{name}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>

      {shown ? (
        <div className="grid gap-3 rounded-control border border-line bg-surface-sunken p-4">
          <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <span className="font-medium text-ink">{formatFeePeriod(shown.month)}</span>
            <span className="text-sm text-ink-muted">
              {shown.dues === 0 ? 'No fees' : `${feeCount(shown.dues)} asked for`}
            </span>
          </p>
          <dl className="grid grid-cols-1 gap-x-6 gap-y-2 min-[420px]:grid-cols-3">
            <div>
              <dt className="text-sm text-ink-muted">Asked for</dt>
              <dd className="font-medium text-ink tabular-nums">{formatInr(shown.billed)}</dd>
            </div>
            <div>
              <dt className="flex items-center gap-2 text-sm text-ink-muted">
                <span
                  aria-hidden="true"
                  className={cn('size-2.5 rounded-xs', SERIES.collected.swatch)}
                />
                {SERIES.collected.label}
              </dt>
              <dd className="font-medium text-ink tabular-nums">{formatInr(shown.collected)}</dd>
            </div>
            <div>
              <dt className="flex items-center gap-2 text-sm text-ink-muted">
                <span
                  aria-hidden="true"
                  className={cn('size-2.5 rounded-xs', SERIES.outstanding.swatch)}
                />
                {SERIES.outstanding.label}
              </dt>
              <dd className="font-medium text-ink tabular-nums">{formatInr(shown.outstanding)}</dd>
            </div>
          </dl>
        </div>
      ) : null}

      {/* The same figures as a table, for people who use a screen reader. */}
      <table className="sr-only">
        <caption>Fees collected and still open, month by month</caption>
        <thead>
          <tr>
            <th scope="col">Month</th>
            <th scope="col">Asked for</th>
            <th scope="col">Collected</th>
            <th scope="col">Still open</th>
            <th scope="col">Fees</th>
          </tr>
        </thead>
        <tbody>
          {months.map((month) => (
            <tr key={month.month}>
              <th scope="row">{formatFeePeriod(month.month)}</th>
              <td>{formatInr(month.billed)}</td>
              <td>{formatInr(month.collected)}</td>
              <td>{formatInr(month.outstanding)}</td>
              <td>{month.dues}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
