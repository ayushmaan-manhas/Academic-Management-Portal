import { describe, expect, it } from 'vitest';
import {
  addDays,
  addMonths,
  dateInIst,
  dayParts,
  daysInMonth,
  formatDate,
  formatDateTime,
  formatLongDate,
  formatMeeting,
  formatTime,
  formatTimeAgo,
  formatTimeOfDay,
  greetingFor,
  hourInIst,
  monthGrid,
  parseYmd,
  shortMonthNames,
  todayInIst,
  weekdayIndex,
} from './dates.ts';

describe('todayInIst', () => {
  it('gives the Indian date, even when it is still yesterday in UTC', () => {
    // 20:00 UTC on 3 December is 01:30 on 4 December in India.
    expect(todayInIst(new Date('2026-12-03T20:00:00Z'))).toBe('2026-12-04');
    // 18:00 UTC is 23:30 the same day in India.
    expect(todayInIst(new Date('2026-12-03T18:00:00Z'))).toBe('2026-12-03');
  });
});

describe('parseYmd', () => {
  it('accepts real dates and rejects impossible ones', () => {
    expect(parseYmd('2026-12-04')?.toISOString()).toBe('2026-12-04T00:00:00.000Z');
    expect(parseYmd('2026-02-30')).toBeNull();
    expect(parseYmd('04-12-2026')).toBeNull();
    expect(parseYmd('')).toBeNull();
  });
});

describe('addDays and addMonths', () => {
  it('crosses month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });

  it('keeps the day where the month allows it', () => {
    expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
    expect(addMonths('2026-12-15', 1)).toBe('2027-01-15');
    expect(addMonths('2026-03-31', -1)).toBe('2026-02-28');
  });
});

describe('the calendar follows Indian conventions', () => {
  it('starts every week on Sunday', () => {
    const weeks = monthGrid('2026-12-04');
    expect(weeks).toHaveLength(6);
    for (const week of weeks) {
      expect(week).toHaveLength(7);
      expect(weekdayIndex(week[0] ?? '')).toBe(0);
      expect(weekdayIndex(week[6] ?? '')).toBe(6);
    }
  });

  it('pads the first row with the end of the previous month', () => {
    // 1 December 2026 is a Tuesday, so the row starts on Sunday 29 November.
    const firstWeek = monthGrid('2026-12-04')[0];
    expect(firstWeek?.[0]).toBe('2026-11-29');
    expect(firstWeek?.[2]).toBe('2026-12-01');
  });

  it('writes dates the Indian way: day, then month, then year', () => {
    expect(formatDate('2026-12-04')).toBe('4 Dec 2026');
    expect(formatLongDate('2026-12-04')).toMatch(/^Friday,? 4 December 2026$/);
  });
});

describe('times of day in India', () => {
  it('shows a timestamp in India time, with am and pm', () => {
    // 14:15 UTC is 7:45 in the evening in India.
    expect(formatDateTime('2026-12-04T14:15:00Z')).toMatch(/^4 Dec 2026, 7:45\spm$/);
    expect(formatDateTime('not a date')).toBe('');
  });

  it('greets by the Indian clock, not the computer’s', () => {
    // 01:00 UTC is 6:30 in the morning in India.
    expect(hourInIst(new Date('2026-12-04T01:00:00Z'))).toBe(6);
    expect(greetingFor(new Date('2026-12-04T01:00:00Z'))).toBe('Good morning');
    // 08:00 UTC is 1:30 in the afternoon.
    expect(greetingFor(new Date('2026-12-04T08:00:00Z'))).toBe('Good afternoon');
    // 13:00 UTC is 6:30 in the evening.
    expect(greetingFor(new Date('2026-12-04T13:00:00Z'))).toBe('Good evening');
    // 19:00 UTC is half past midnight.
    expect(hourInIst(new Date('2026-12-04T19:00:00Z'))).toBe(0);
    expect(greetingFor(new Date('2026-12-04T19:00:00Z'))).toBe('Good evening');
  });
});

describe('meeting times', () => {
  it('reads a moment as a time and a day in India', () => {
    // 20:00 UTC on the 11th is 1:30 at night on the 12th in India.
    expect(formatTime('2026-12-11T20:00:00Z')).toMatch(/^1:30\sam$/);
    expect(dateInIst('2026-12-11T20:00:00Z')).toBe('2026-12-12');
    expect(formatMeeting('2026-12-12T11:00:00Z')).toMatch(
      /^Saturday,? 12 December 2026, 4:30\spm$/,
    );
    expect(formatMeeting('not a date')).toBe('');
  });

  it('writes clock times with am and pm', () => {
    expect(formatTimeOfDay('00:15')).toBe('12:15 am');
    expect(formatTimeOfDay('09:00')).toBe('9:00 am');
    expect(formatTimeOfDay('12:00')).toBe('12:00 pm');
    expect(formatTimeOfDay('16:30')).toBe('4:30 pm');
  });

  it('splits a date into the pieces of a day tile', () => {
    expect(dayParts('2026-12-12')).toEqual({ weekday: 'Sat', day: '12', month: 'Dec' });
  });
});

describe('the pieces of a date picker', () => {
  it('names the twelve months in order', () => {
    const names = shortMonthNames();
    expect(names).toHaveLength(12);
    expect(names[0]).toBe('Jan');
    expect(names[1]).toBe('Feb');
    expect(names[11]).toBe('Dec');
  });

  it('knows how long each month is, leap years too', () => {
    expect(daysInMonth(2026, 1)).toBe(31);
    expect(daysInMonth(2026, 4)).toBe(30);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2012, 2)).toBe(29);
    // A century is a leap year only when 400 divides it.
    expect(daysInMonth(2000, 2)).toBe(29);
    expect(daysInMonth(1900, 2)).toBe(28);
    expect(daysInMonth(2026, 12)).toBe(31);
  });
});

describe('formatTimeAgo', () => {
  // 7:45 pm on 4 December 2026 in India.
  const now = new Date('2026-12-04T14:15:00Z');
  const ago = (minutes: number): string =>
    formatTimeAgo(new Date(now.getTime() - minutes * 60_000), now);

  it('counts minutes, then hours, within the same day', () => {
    expect(ago(0)).toBe('Just now');
    expect(ago(1)).toBe('1 min ago');
    expect(ago(59)).toBe('59 min ago');
    expect(ago(60)).toBe('1 hr ago');
    expect(ago(5 * 60 + 30)).toBe('5 hr ago');
  });

  it('says "Yesterday" by the calendar in India, and gives the date after that', () => {
    // 11:50 pm the evening before in India is under 24 hours ago, but it is yesterday.
    expect(formatTimeAgo('2026-12-03T18:20:00Z', now)).toBe('Yesterday, 11:50 pm');
    expect(formatTimeAgo('2026-12-02T04:30:00Z', now)).toBe('2 Dec 2026, 10:00 am');
  });

  it('gives nothing for a date that cannot be read', () => {
    expect(formatTimeAgo('not a date', now)).toBe('');
  });
});
