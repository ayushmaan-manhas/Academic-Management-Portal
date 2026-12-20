import { useId, useState } from 'react';
import { STUDENT_MAX_AGE, STUDENT_MIN_AGE } from '@study-shack/shared';
import { FieldMessage } from '../../components/ui/field.tsx';
import { Select, type SelectOption } from '../../components/ui/index.ts';
import { daysInMonth, shortMonthNames, todayInIst } from '../../lib/dates.ts';

interface DateOfBirthFieldProps {
  // "YYYY-MM-DD", or '' until all three parts are chosen.
  value: string;
  onChange: (value: string) => void;
  error?: string | undefined;
}

interface Parts {
  day: string;
  month: string;
  year: string;
}

function partsOf(value: string): Parts {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  return match
    ? { year: match[1] ?? '', month: match[2] ?? '', day: match[3] ?? '' }
    : { day: '', month: '', year: '' };
}

const joined = ({ day, month, year }: Parts): string =>
  day && month && year ? `${year}-${month}-${day}` : '';

const MONTHS: ReadonlyArray<SelectOption> = shortMonthNames().map((name, index) => ({
  value: String(index + 1).padStart(2, '0'),
  label: name,
}));

// A date of birth as three short lists: day, month and year. A calendar would mean
// paging back ten or fifteen years a month at a time.
export function DateOfBirthField({ value, onChange, error }: DateOfBirthFieldProps) {
  const errorId = useId();
  const [parts, setParts] = useState(() => partsOf(value));
  // When the form puts a different date in (a reset), the lists follow it.
  const [known, setKnown] = useState(value);
  if (value !== known) {
    setKnown(value);
    if (value !== joined(parts)) setParts(partsOf(value));
  }

  const thisYear = Number(todayInIst().slice(0, 4));
  const years: SelectOption[] = [];
  for (let year = thisYear - STUDENT_MIN_AGE; year >= thisYear - STUDENT_MAX_AGE - 1; year -= 1) {
    years.push({ value: String(year), label: String(year) });
  }
  // February offers 28 or 29 days once the month (and the year) are known.
  const lastDay = parts.month ? daysInMonth(Number(parts.year || '2024'), Number(parts.month)) : 31;
  const days: SelectOption[] = Array.from({ length: lastDay }, (_, index) => ({
    value: String(index + 1).padStart(2, '0'),
    label: String(index + 1),
  }));

  const change = (changed: Partial<Parts>): void => {
    const next = { ...parts, ...changed };
    // 31 does not exist in a 30-day month: the day is asked for again.
    if (next.day && next.month) {
      const limit = daysInMonth(Number(next.year || '2024'), Number(next.month));
      if (Number(next.day) > limit) next.day = '';
    }
    setParts(next);
    const date = joined(next);
    setKnown(date);
    onChange(date);
  };

  return (
    <fieldset aria-describedby={error ? errorId : undefined}>
      <legend className="mb-2 text-sm font-medium text-ink-muted">Date of birth</legend>
      <div className="grid grid-cols-3 gap-2">
        {/* Dense, so a four-digit year fits a third of a phone's width. */}
        <Select
          dense
          label="Day"
          value={parts.day}
          onChange={(day) => change({ day })}
          options={days}
        />
        <Select
          dense
          label="Month"
          value={parts.month}
          onChange={(month) => change({ month })}
          options={MONTHS}
        />
        <Select
          dense
          label="Year"
          value={parts.year}
          onChange={(year) => change({ year })}
          options={years}
        />
      </div>
      <FieldMessage errorId={errorId} hintId={errorId} error={error} />
    </fieldset>
  );
}
