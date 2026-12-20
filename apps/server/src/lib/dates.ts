// Dates in India.
//
// A timestamp (a JavaScript Date) is one moment, the same everywhere. A calendar day is
// not: 11:30 pm on Monday in London is already Tuesday in India. Everything the academy
// shows people is in India's time, so calendar days are kept as text ("2026-12-07") and
// turned into moments only here. India has no daylight saving, so its clock is always
// 5 hours 30 minutes ahead of UTC.

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;
export const HOUR_MS = 60 * 60 * 1000;
export const MINUTE_MS = 60 * 1000;

// The calendar day in India at this moment: "2026-12-07".
export function istDateOf(moment: Date): string {
  return new Date(moment.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

// The moment when the clock in India shows this day and time.
export function istMoment(date: string, time = '00:00'): Date {
  return new Date(`${date}T${time}:00+05:30`);
}

// The first moment of the day after `date`, which is where a day's range ends.
export function istDayEnd(date: string): Date {
  return new Date(istMoment(date).getTime() + DAY_MS);
}

// "2026-12-31" plus 1 day is "2027-01-01".
export function addDays(date: string, days: number): string {
  return new Date(new Date(`${date}T00:00:00Z`).getTime() + days * DAY_MS)
    .toISOString()
    .slice(0, 10);
}

// 0 is Sunday, 6 is Saturday.
export function weekdayOf(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

const dateTimeFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

// For emails: "Saturday 12 December 2026 at 4:30 pm".
export function formatIstDateTime(moment: Date): string {
  const parts = Object.fromEntries(
    dateTimeFormat.formatToParts(moment).map((part) => [part.type, part.value]),
  );
  const time = `${parts.hour ?? ''}:${parts.minute ?? ''} ${(parts.dayPeriod ?? '').toLowerCase()}`;
  return `${parts.weekday ?? ''} ${parts.day ?? ''} ${parts.month ?? ''} ${parts.year ?? ''} at ${time}`;
}

const dayFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

// A calendar day as people read it: "2026-12-10" becomes "10 December 2026".
export function formatIstDate(date: string): string {
  return dayFormat.format(new Date(`${date}T00:00:00Z`));
}

const shortDayFormat = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

// The short form, for tables: "2026-12-10" becomes "10 Dec 2026".
export function formatIstDateShort(date: string): string {
  return shortDayFormat.format(new Date(`${date}T00:00:00Z`));
}

// "16:30" as people say it: "4:30 pm".
export function formatTimeOfDay(time: string): string {
  const [hours = '0', minutes = '00'] = time.split(':');
  const hour = Number(hours);
  return `${hour % 12 === 0 ? 12 : hour % 12}:${minutes} ${hour < 12 ? 'am' : 'pm'}`;
}
