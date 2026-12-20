import {
  minutesOfDay,
  type AppointmentSettings,
  type BlockedDate,
  type WeeklyHours,
} from '@study-shack/shared';
import { addDays, HOUR_MS, istDateOf, istMoment, MINUTE_MS, weekdayOf } from '../../lib/dates.js';

// Works out which meeting times are free. It only does arithmetic on what it is given
// and never touches the database, so every rule can be tested with fixed dates.

export interface TimeRange {
  startAt: Date;
  endAt: Date;
}

export interface DaySlots {
  // A calendar day in India.
  date: string;
  blockedReason: string | null;
  slots: TimeRange[];
}

interface SlotInput {
  // The branch's weekly hours and blocked days.
  weekly: ReadonlyArray<WeeklyHours>;
  blockedDates: ReadonlyArray<BlockedDate>;
  rules: AppointmentSettings;
  // Times the teacher is already booked, at any branch.
  busy: ReadonlyArray<TimeRange>;
  now: Date;
  // The days asked for, both included. Days outside the bookable range are left out.
  from?: string | undefined;
  to?: string | undefined;
}

// The first and last day a visitor may book: today, and `bookingWindowDays` from today.
export function bookableDays(now: Date, rules: AppointmentSettings): { from: string; to: string } {
  const today = istDateOf(now);
  return { from: today, to: addDays(today, rules.bookingWindowDays) };
}

function pad(value: number): string {
  return String(value).padStart(2, '0');
}

export function generateSlots(input: SlotInput): DaySlots[] {
  const { weekly, blockedDates, rules, busy, now } = input;
  const bookable = bookableDays(now, rules);
  const first = input.from && input.from > bookable.from ? input.from : bookable.from;
  const last = input.to && input.to < bookable.to ? input.to : bookable.to;

  // The teacher needs this much warning, so nothing sooner is offered.
  const earliest = now.getTime() + rules.minNoticeHours * HOUR_MS;
  const blocked = new Map(blockedDates.map((entry) => [entry.date, entry.reason]));
  const length = rules.slotMinutes;

  const days: DaySlots[] = [];
  for (let date = first; date <= last; date = addDays(date, 1)) {
    const reason = blocked.get(date);
    if (reason !== undefined) {
      days.push({ date, blockedReason: reason || 'Closed', slots: [] });
      continue;
    }

    const weekday = weekdayOf(date);
    const slots: TimeRange[] = [];
    for (const hours of weekly) {
      if (hours.weekday !== weekday) continue;
      const end = minutesOfDay(hours.end);
      // Step through the stretch one slot at a time. A leftover shorter than a slot
      // at the end is not offered.
      for (let minute = minutesOfDay(hours.start); minute + length <= end; minute += length) {
        const startAt = istMoment(date, `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`);
        const endAt = new Date(startAt.getTime() + length * MINUTE_MS);
        if (startAt.getTime() < earliest) continue;
        // Two ranges overlap when each starts before the other ends.
        const taken = busy.some((range) => range.startAt < endAt && startAt < range.endAt);
        if (!taken) slots.push({ startAt, endAt });
      }
    }
    slots.sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
    days.push({ date, blockedReason: null, slots });
  }
  return days;
}
