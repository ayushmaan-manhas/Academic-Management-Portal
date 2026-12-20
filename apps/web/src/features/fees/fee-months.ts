import { formatFeePeriod } from '@study-shack/shared';
import type { SelectOption } from '../../components/ui/index.ts';
import { addMonths, todayInIst } from '../../lib/dates.ts';

// The month India is in today, as a fee period: "2026-12".
export function currentPeriod(): string {
  return todayInIst().slice(0, 7);
}

// Months for a dropdown, newest first: from `ahead` months after this one back to
// `back` months before it.
export function monthChoices(back: number, ahead: number): SelectOption[] {
  const first = `${currentPeriod()}-01`;
  const choices: SelectOption[] = [];
  for (let offset = ahead; offset >= -back; offset -= 1) {
    const period = addMonths(first, offset).slice(0, 7);
    choices.push({ value: period, label: formatFeePeriod(period) });
  }
  return choices;
}
