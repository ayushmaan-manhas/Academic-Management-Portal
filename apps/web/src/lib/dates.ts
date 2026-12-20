// Calendar dates are plain "YYYY-MM-DD" strings in Indian time .
// The helpers below do their maths in UTC on purpose: a calendar date has no time zone,
// and UTC has no daylight saving, so adding days can never skip or repeat a date.

// This project is for India: every date, number and amount uses the Indian English
// locale and Indian Standard Time. Nothing here follows another region's conventions.
const LOCALE = 'en-IN';
const IST = 'Asia/Kolkata';

const istParts = new Intl.DateTimeFormat(LOCALE, {
  timeZone: IST,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

// Today's date in India as "YYYY-MM-DD", whatever the device's own time zone is.
export function todayInIst(now: Date = new Date()): string {
  // formatToParts gives the day, month and year separately, so the result doesn't
  // depend on the order a locale writes them in.
  const parts = istParts.formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((entry) => entry.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

// Turns "2026-12-04" into a Date at UTC midnight. Returns null if it isn't a real date.
export function parseYmd(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  // Date.UTC rolls bad dates over (31 February becomes 3 March), so check it kept ours.
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return date;
}

export function toYmd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(ymd: string, days: number): string {
  const date = parseYmd(ymd);
  if (!date) return ymd;
  date.setUTCDate(date.getUTCDate() + days);
  return toYmd(date);
}

// How many days from one calendar day to another: 2 from "2026-12-08" to "2026-12-10",
// and -1 to the day before.
export function daysBetween(from: string, to: string): number {
  const start = parseYmd(from);
  const end = parseYmd(to);
  if (!start || !end) return 0;
  return Math.round((end.getTime() - start.getTime()) / 86_400_000);
}

// Moves by whole months. The day is kept where possible: 31 January plus one month is 28 or 29 February.
export function addMonths(ymd: string, months: number): string {
  const date = parseYmd(ymd);
  if (!date) return ymd;
  const day = date.getUTCDate();
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const lastDay = new Date(
    Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
  ).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  return toYmd(target);
}

// Which column of the calendar a date falls in. The week starts on Sunday, as it
// does in India (many European calendars start on Monday instead).
// Sunday is 0 and Saturday is 6.
export function weekdayIndex(ymd: string): number {
  return parseYmd(ymd)?.getUTCDay() ?? 0;
}

// The weeks to show for the month that contains `ymd`: rows of 7 dates, Sunday first.
// The first and last rows include days from the months on either side.
export function monthGrid(ymd: string): string[][] {
  const date = parseYmd(ymd);
  if (!date) return [];
  const first = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
  // How many days of the previous month come before the 1st in its row.
  const offset = first.getUTCDay();
  let cursor = addDays(toYmd(first), -offset);

  const weeks: string[][] = [];
  for (let week = 0; week < 6; week += 1) {
    const row: string[] = [];
    for (let day = 0; day < 7; day += 1) {
      row.push(cursor);
      cursor = addDays(cursor, 1);
    }
    weeks.push(row);
  }
  return weeks;
}

export function isSameMonth(a: string, b: string): boolean {
  return a.slice(0, 7) === b.slice(0, 7);
}

const displayDate = new Intl.DateTimeFormat(LOCALE, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const longDate = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});
const monthYear = new Intl.DateTimeFormat(LOCALE, {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

const shortMonth = new Intl.DateTimeFormat(LOCALE, { month: 'short', timeZone: 'UTC' });

// "Jan" to "Dec", in order.
export function shortMonthNames(): string[] {
  return Array.from({ length: 12 }, (_, month) => shortMonth.format(Date.UTC(2026, month, 1)));
}

// How many days a month has. `month` counts from 1.
export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

// "4 Dec 2026"
export function formatDate(ymd: string): string {
  const date = parseYmd(ymd);
  return date ? displayDate.format(date) : '';
}

// "Friday 4 December 2026", for screen readers.
export function formatLongDate(ymd: string): string {
  const date = parseYmd(ymd);
  return date ? longDate.format(date) : '';
}

// "December 2026"
export function formatMonthYear(ymd: string): string {
  const date = parseYmd(ymd);
  return date ? monthYear.format(date) : '';
}

// A month written "2026-12": "Dec" for a chart's axis, and "December 2026" in full.
export function formatShortMonth(month: string): string {
  const date = parseYmd(`${month}-01`);
  return date ? shortMonth.format(date) : '';
}

export function formatMonth(month: string): string {
  return formatMonthYear(`${month}-01`);
}

const dateTimeFormatter = new Intl.DateTimeFormat(LOCALE, {
  timeZone: IST,
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

// A moment in time, shown in India time: "4 Dec 2026, 7:45 pm".
// Takes a timestamp from the API (an ISO string) or a Date.
export function formatDateTime(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? '' : dateTimeFormatter.format(date);
}

const timeFormatter = new Intl.DateTimeFormat(LOCALE, {
  timeZone: IST,
  hour: 'numeric',
  minute: '2-digit',
  hour12: true,
});

// How long ago a moment was, for lists of news: "Just now", "5 min ago", "3 hr ago",
// "Yesterday, 4:30 pm", and the full date and time for anything older.
export function formatTimeAgo(value: string | Date, now: Date = new Date()): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '';
  const minutes = Math.floor((now.getTime() - date.getTime()) / 60_000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  // "Today" and "yesterday" follow the calendar in India, not the last 24 hours.
  const today = todayInIst(now);
  const day = todayInIst(date);
  if (day === today) return `${Math.floor(minutes / 60)} hr ago`;
  if (day === addDays(today, -1)) return `Yesterday, ${timeFormatter.format(date)}`;
  return dateTimeFormatter.format(date);
}

const istHourFormatter = new Intl.DateTimeFormat(LOCALE, {
  timeZone: IST,
  hour: 'numeric',
  hourCycle: 'h23',
});

// The hour of the day in India, from 0 to 23.
export function hourInIst(now: Date = new Date()): number {
  return Number(istHourFormatter.format(now)) % 24;
}

// A greeting for the dashboards that follows the time of day in India.
export function greetingFor(now: Date = new Date()): string {
  const hour = hourInIst(now);
  if (hour >= 5 && hour < 12) return 'Good morning';
  if (hour >= 12 && hour < 17) return 'Good afternoon';
  return 'Good evening';
}

// ---------- Times ----------

// The time of day in India at a moment: "4:30 pm".
export function formatTime(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? '' : timeFormatter.format(date);
}

// The calendar date in India at a moment, as "YYYY-MM-DD".
export function dateInIst(value: string | Date): string {
  const date = typeof value === 'string' ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? '' : todayInIst(date);
}

// A clock time kept as "16:30", the way people say it: "4:30 pm".
export function formatTimeOfDay(time: string): string {
  const [hours = '0', minutes = '00'] = time.split(':');
  const hour = Number(hours);
  return `${hour % 12 === 0 ? 12 : hour % 12}:${minutes} ${hour < 12 ? 'am' : 'pm'}`;
}

const shortWeekday = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', timeZone: 'UTC' });

// The pieces of a date for a compact day tile: { weekday: "Sat", day: "12", month: "Dec" }.
export function dayParts(ymd: string): { weekday: string; day: string; month: string } {
  const date = parseYmd(ymd);
  if (!date) return { weekday: '', day: '', month: '' };
  return {
    weekday: shortWeekday.format(date),
    day: String(date.getUTCDate()),
    month: shortMonth.format(date),
  };
}

// A meeting's day and time together: "Saturday, 12 December 2026, 4:30 pm".
export function formatMeeting(value: string | Date): string {
  const ymd = dateInIst(value);
  return ymd ? `${formatLongDate(ymd)}, ${formatTime(value)}` : '';
}
