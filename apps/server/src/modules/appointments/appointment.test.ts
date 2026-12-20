import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  AcademySettings,
  AdminAppointment,
  AdminBranch,
  Appointment as AppointmentView,
  AppointmentBooked,
  AppointmentCalendarDay,
  AppointmentSettings,
  AppointmentStatus,
  BranchSlots,
  InboxItem,
  WeeklyHours,
} from '@study-shack/shared';
import { createApp } from '../../app.js';
import { JobModel } from '../../jobs/job.model.js';
import { addDays, DAY_MS, HOUR_MS, istDateOf, istMoment, weekdayOf } from '../../lib/dates.js';
import { hashToken } from '../../lib/secure-tokens.js';
import {
  adminToken,
  bearer,
  createBranch,
  createUser,
  signIn,
  type Envelope,
} from '../../test/factories.js';
import { startTestDatabase, stopTestDatabase } from '../../test/mongo.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { BranchModel, type BranchDocument } from '../branches/branch.model.js';
import { InboxModel, NotificationModel } from '../notifications/notification.model.js';
import { SettingsModel } from '../settings/settings.model.js';
import { UserModel } from '../users/user.model.js';
import { AppointmentModel } from './appointment.model.js';
import { sendDueReminders } from './appointment.service.js';
import { generateSlots } from './slots.js';

let app: Express;

beforeAll(async () => {
  await startTestDatabase();
  app = createApp();
  // The unique index must exist before two bookings race for a slot.
  await AppointmentModel.init();
});

afterAll(async () => {
  await stopTestDatabase();
});

beforeEach(async () => {
  await Promise.all([
    AppointmentModel.deleteMany({}),
    NotificationModel.deleteMany({}),
    InboxModel.deleteMany({}),
    BranchModel.deleteMany({}),
    UserModel.deleteMany({}),
    JobModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
    SettingsModel.deleteMany({}),
  ]);
});

const RULES: AppointmentSettings = { slotMinutes: 30, bookingWindowDays: 30, minNoticeHours: 12 };

// A day `days` from today in India, and hours on that day's weekday.
const today = (): string => istDateOf(new Date());
const dayFromNow = (days: number): string => addDays(today(), days);
const hoursOn = (date: string, start: string, end: string): WeeklyHours[] => [
  { weekday: weekdayOf(date), start, end },
];
// The times of day, in India, of a list of slots: ["16:00", "16:30"].
const timesOf = (slots: ReadonlyArray<{ startAt: string | Date }>): string[] =>
  slots.map((slot) =>
    new Date(new Date(slot.startAt).getTime() + 5.5 * HOUR_MS).toISOString().slice(11, 16),
  );

async function branchWithHours(
  date: string,
  start = '16:00',
  end = '18:00',
  overrides: Parameters<typeof createBranch>[0] = {},
): Promise<BranchDocument> {
  return createBranch({
    appointmentHours: { weekly: hoursOn(date, start, end), blockedDates: [] },
    ...overrides,
  });
}

function bookingBody(branchId: string, startAt: string, overrides: Record<string, unknown> = {}) {
  return {
    branchId,
    startAt,
    visitor: {
      name: 'Meera Sharma',
      relation: 'parent',
      phone: '98765 43210',
      email: 'Meera@Example.com',
      board: 'CBSE',
      classLevel: '9',
    },
    purpose: 'admission',
    message: 'We would like to see the classroom.',
    ...overrides,
  };
}

async function slotsOf(branchId: string, date: string): Promise<string[]> {
  const res = await request(app).get(`/api/v1/branches/${branchId}/slots?from=${date}&to=${date}`);
  expect(res.status).toBe(200);
  const body = res.body as Envelope<BranchSlots>;
  return timesOf(body.data?.days[0]?.slots ?? []);
}

async function book(
  branchId: string,
  date: string,
  time: string,
  overrides: Record<string, unknown> = {},
): Promise<AppointmentBooked> {
  const res = await request(app)
    .post('/api/v1/appointments')
    .send(bookingBody(branchId, istMoment(date, time).toISOString(), overrides));
  if (res.status !== 201) throw new Error(`Booking failed: ${res.status} ${res.text}`);
  return (res.body as Envelope<AppointmentBooked>).data as AppointmentBooked;
}

const emailsTo = async (address: string): Promise<Array<{ subject: string; text: string }>> =>
  (await JobModel.find({ 'payload.to': address }).sort({ createdAt: 1 }).lean()).map((job) => ({
    subject: String(job.payload.subject),
    text: String(job.payload.text),
  }));

// The secret in the manage link of an email's text.
function tokenIn(text: string): string {
  const token = /\/appointments\/manage\/([A-Za-z0-9_-]{43})/.exec(text)?.[1];
  if (!token) throw new Error('No manage link in this email.');
  return token;
}

describe('working out free slots', () => {
  // Monday 7 December 2026, 10:00 am in India.
  const now = new Date('2026-12-07T04:30:00.000Z');
  const weekly: WeeklyHours[] = [
    { weekday: 1, start: '16:00', end: '18:00' },
    { weekday: 3, start: '10:00', end: '11:00' },
  ];
  const slotsFor = (
    date: string,
    extra: Partial<Parameters<typeof generateSlots>[0]> = {},
  ): string[] =>
    timesOf(
      generateSlots({
        weekly,
        blockedDates: [],
        rules: RULES,
        busy: [],
        now,
        from: date,
        to: date,
        ...extra,
      }).flatMap((day) => day.slots),
    );

  it('offers the branch hours, one slot at a time, on the right weekdays only', () => {
    expect(slotsFor('2026-12-14')).toEqual(['16:00', '16:30', '17:00', '17:30']);
    expect(slotsFor('2026-12-09')).toEqual(['10:00', '10:30']);
    // Tuesday has no hours.
    expect(slotsFor('2026-12-08')).toEqual([]);
  });

  it('keeps the minimum notice', () => {
    // 10 am plus 12 hours is 10 pm, so nothing is left today.
    expect(slotsFor('2026-12-07')).toEqual([]);
    // With 6 hours of notice, 4 pm is exactly on the limit and is offered.
    expect(slotsFor('2026-12-07', { rules: { ...RULES, minNoticeHours: 6 } })).toEqual([
      '16:00',
      '16:30',
      '17:00',
      '17:30',
    ]);
    expect(slotsFor('2026-12-07', { rules: { ...RULES, minNoticeHours: 7 } })).toEqual([
      '17:00',
      '17:30',
    ]);
  });

  it('offers nothing on a blocked date, and says why', () => {
    const [day] = generateSlots({
      weekly,
      blockedDates: [{ date: '2026-12-14', reason: 'Holiday' }],
      rules: RULES,
      busy: [],
      now,
      from: '2026-12-14',
      to: '2026-12-14',
    });
    expect(day).toMatchObject({ date: '2026-12-14', blockedReason: 'Holiday', slots: [] });
  });

  it('leaves out a time the teacher is already booked for', () => {
    const busy = [
      { startAt: istMoment('2026-12-14', '16:30'), endAt: istMoment('2026-12-14', '17:00') },
    ];
    expect(slotsFor('2026-12-14', { busy })).toEqual(['16:00', '17:00', '17:30']);
    // After the slot length changes, an old booking still blocks every new slot it touches.
    expect(slotsFor('2026-12-14', { busy, rules: { ...RULES, slotMinutes: 20 } })).toEqual([
      '16:00',
      '17:00',
      '17:20',
      '17:40',
    ]);
  });

  it('stops at the end of the booking window', () => {
    const rules = { ...RULES, bookingWindowDays: 7 };
    // Monday 14 December is day 7: the last one.
    expect(slotsFor('2026-12-14', { rules })).toHaveLength(4);
    expect(slotsFor('2026-12-16', { rules })).toEqual([]);
    const all = generateSlots({ weekly, blockedDates: [], rules, busy: [], now });
    expect(all.map((day) => day.date)).toEqual([
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
      '2026-12-14',
    ]);
  });

  it('does not offer a leftover that is shorter than a slot', () => {
    expect(
      slotsFor('2026-12-14', { weekly: [{ weekday: 1, start: '16:00', end: '16:50' }] }),
    ).toEqual(['16:00']);
  });

  it('counts days by the calendar in India, not in UTC', () => {
    const [day] = generateSlots({
      weekly: [{ weekday: 1, start: '05:00', end: '05:30' }],
      blockedDates: [],
      rules: RULES,
      busy: [],
      now,
      from: '2026-12-14',
      to: '2026-12-14',
    });
    // 5 am on Monday in India is still Sunday evening in UTC.
    expect(day?.slots[0]?.startAt.toISOString()).toBe('2026-12-13T23:30:00.000Z');
  });
});

describe('a branch’s appointment hours', () => {
  it('saves the hours in order, and writes an audit entry', async () => {
    const token = await adminToken(app);
    const branch = await createBranch({ name: 'Sector 17' });

    const res = await request(app)
      .put(`/api/v1/admin/branches/${branch.id}/appointment-hours`)
      .set(bearer(token))
      .send({
        weekly: [
          { weekday: 3, start: '16:00', end: '18:00' },
          { weekday: 1, start: '16:00', end: '18:00' },
        ],
        blockedDates: [{ date: '2026-12-25', reason: 'Christmas' }],
      });

    expect(res.status).toBe(200);
    const saved = (res.body as Envelope<AdminBranch>).data;
    expect(saved?.appointmentHours.weekly.map((entry) => entry.weekday)).toEqual([1, 3]);
    expect(saved?.appointmentHours.blockedDates).toEqual([
      { date: '2026-12-25', reason: 'Christmas' },
    ]);
    const audit = await AuditLogModel.findOne({
      action: 'branch.appointment_hours_updated',
    }).lean();
    expect(audit?.summary).toContain('Sector 17');
  });

  it('refuses hours that overlap another branch, and names that branch', async () => {
    const token = await adminToken(app);
    await createBranch({
      name: 'Sector 35',
      appointmentHours: {
        weekly: [{ weekday: 1, start: '16:00', end: '18:00' }],
        blockedDates: [],
      },
    });
    const branch = await createBranch({ name: 'Phase 7' });

    const res = await request(app)
      .put(`/api/v1/admin/branches/${branch.id}/appointment-hours`)
      .set(bearer(token))
      .send({
        weekly: [
          { weekday: 2, start: '16:00', end: '18:00' },
          { weekday: 1, start: '17:30', end: '19:00' },
        ],
        blockedDates: [],
      });

    expect(res.status).toBe(409);
    const body = res.body as Envelope;
    expect(body.error?.code).toBe('HOURS_OVERLAP');
    expect(body.error?.message).toContain('"Sector 35" on Monday (4:00 pm to 6:00 pm)');
    expect(Object.keys(body.error?.fields ?? {})).toEqual(['weekly.1.start']);
    // Nothing was saved.
    const stored = await BranchModel.findById(branch.id).lean();
    expect(stored?.appointmentHours?.weekly ?? []).toEqual([]);
  });

  it('allows hours that only touch another branch’s, and the same hours on another day', async () => {
    const token = await adminToken(app);
    await createBranch({
      appointmentHours: {
        weekly: [{ weekday: 1, start: '16:00', end: '18:00' }],
        blockedDates: [],
      },
    });
    const branch = await createBranch();

    const res = await request(app)
      .put(`/api/v1/admin/branches/${branch.id}/appointment-hours`)
      .set(bearer(token))
      .send({
        weekly: [
          { weekday: 1, start: '18:00', end: '19:00' },
          { weekday: 2, start: '16:00', end: '18:00' },
        ],
        blockedDates: [],
      });
    expect(res.status).toBe(200);
  });

  it('refuses rows that overlap each other, end before they start, or repeat a date', async () => {
    const token = await adminToken(app);
    const branch = await createBranch();
    const put = (body: unknown) =>
      request(app)
        .put(`/api/v1/admin/branches/${branch.id}/appointment-hours`)
        .set(bearer(token))
        .send(body as object);

    const overlapping = await put({
      weekly: [
        { weekday: 1, start: '16:00', end: '18:00' },
        { weekday: 1, start: '17:00', end: '19:00' },
      ],
      blockedDates: [],
    });
    expect(overlapping.status).toBe(400);
    expect((overlapping.body as Envelope).error?.fields).toHaveProperty(['weekly.1.start']);

    const backwards = await put({
      weekly: [{ weekday: 1, start: '18:00', end: '16:00' }],
      blockedDates: [],
    });
    expect(backwards.status).toBe(400);

    const repeated = await put({
      weekly: [],
      blockedDates: [
        { date: '2026-12-25', reason: '' },
        { date: '2026-12-25', reason: '' },
      ],
    });
    expect(repeated.status).toBe(400);

    const impossible = await put({
      weekly: [],
      blockedDates: [{ date: '2026-02-30', reason: '' }],
    });
    expect(impossible.status).toBe(400);
  });

  it('is for the admin only', async () => {
    const branch = await createBranch();
    const student = await createUser();
    const { accessToken } = await signIn(app, student.username);
    const body = { weekly: [], blockedDates: [] };

    const anonymous = await request(app)
      .put(`/api/v1/admin/branches/${branch.id}/appointment-hours`)
      .send(body);
    expect(anonymous.status).toBe(401);
    const asStudent = await request(app)
      .put(`/api/v1/admin/branches/${branch.id}/appointment-hours`)
      .set(bearer(accessToken))
      .send(body);
    expect(asStudent.status).toBe(403);
  });
});

describe('the booking rules in Settings', () => {
  const details = {
    academyName: 'The Study Shack',
    contact: { phone: '', email: '', address: '' },
  };

  it('start at 30 minutes, 30 days and 12 hours, and can be changed', async () => {
    const token = await adminToken(app);
    const before = await request(app).get('/api/v1/admin/settings').set(bearer(token));
    expect((before.body as Envelope<AcademySettings>).data?.appointments).toEqual(RULES);

    const res = await request(app)
      .put('/api/v1/admin/settings')
      .set(bearer(token))
      .send({
        ...details,
        appointments: { slotMinutes: 20, bookingWindowDays: 14, minNoticeHours: 2 },
      });
    expect(res.status).toBe(200);
    expect((res.body as Envelope<AcademySettings>).data?.appointments).toEqual({
      slotMinutes: 20,
      bookingWindowDays: 14,
      minNoticeHours: 2,
    });

    // A save that does not mention them leaves them as they are.
    const again = await request(app).put('/api/v1/admin/settings').set(bearer(token)).send(details);
    expect((again.body as Envelope<AcademySettings>).data?.appointments.slotMinutes).toBe(20);
  });

  it('refuses a slot length that is not on the list, and a window that is too long', async () => {
    const token = await adminToken(app);
    const res = await request(app)
      .put('/api/v1/admin/settings')
      .set(bearer(token))
      .send({
        ...details,
        appointments: { slotMinutes: 25, bookingWindowDays: 400, minNoticeHours: 2 },
      });
    expect(res.status).toBe(400);
    const fields = (res.body as Envelope).error?.fields ?? {};
    expect(Object.keys(fields).sort()).toEqual([
      'appointments.bookingWindowDays',
      'appointments.slotMinutes',
    ]);
  });

  it('change the slots that are offered', async () => {
    const token = await adminToken(app);
    const date = dayFromNow(7);
    const branch = await branchWithHours(date, '16:00', '17:00');
    expect(await slotsOf(branch.id, date)).toEqual(['16:00', '16:30']);

    await request(app)
      .put('/api/v1/admin/settings')
      .set(bearer(token))
      .send({
        ...details,
        appointments: { slotMinutes: 20, bookingWindowDays: 3, minNoticeHours: 0 },
      });

    // Day 7 is now outside the 3-day window.
    expect(await slotsOf(branch.id, date)).toEqual([]);
    const near = dayFromNow(2);
    const other = await branchWithHours(near, '09:00', '10:00');
    expect(await slotsOf(other.id, near)).toEqual(['09:00', '09:20', '09:40']);
  });
});

describe('free slots at a branch', () => {
  it('follow the hours and the blocked dates of that branch', async () => {
    await createUser({ role: 'admin' });
    const date = dayFromNow(7);
    const branch = await branchWithHours(date);
    const closed = await createBranch({
      appointmentHours: {
        weekly: hoursOn(date, '10:00', '11:00'),
        blockedDates: [{ date, reason: 'Diwali' }],
      },
    });

    expect(await slotsOf(branch.id, date)).toEqual(['16:00', '16:30', '17:00', '17:30']);

    const res = await request(app).get(
      `/api/v1/branches/${closed.id}/slots?from=${date}&to=${date}`,
    );
    const day = (res.body as Envelope<BranchSlots>).data?.days[0];
    expect(day).toEqual({ date, blockedReason: 'Diwali', slots: [] });
  });

  it('without dates, cover the whole booking window', async () => {
    await createUser({ role: 'admin' });
    const branch = await branchWithHours(dayFromNow(7));
    const res = await request(app).get(`/api/v1/branches/${branch.id}/slots`);
    const body = (res.body as Envelope<BranchSlots>).data;
    expect(body?.from).toBe(today());
    expect(body?.to).toBe(dayFromNow(30));
    expect(body?.days).toHaveLength(31);
    expect(body?.slotMinutes).toBe(30);
  });

  it('leave out a time booked at any branch, because there is one teacher', async () => {
    await createUser({ role: 'admin' });
    const date = dayFromNow(7);
    const first = await branchWithHours(date, '16:00', '17:00');
    await book(first.id, date, '16:30');
    expect(await slotsOf(first.id, date)).toEqual(['16:00']);

    // The hours move to another branch. The booked time is still taken there.
    await BranchModel.updateOne({ _id: first.id }, { $set: { 'appointmentHours.weekly': [] } });
    const second = await branchWithHours(date, '16:00', '17:30');
    expect(await slotsOf(second.id, date)).toEqual(['16:00', '17:00']);
  });

  it('are not shown for a branch that is switched off or unknown', async () => {
    await createUser({ role: 'admin' });
    const date = dayFromNow(7);
    const branch = await branchWithHours(date, '16:00', '18:00', { isActive: false });
    const off = await request(app).get(`/api/v1/branches/${branch.id}/slots`);
    expect(off.status).toBe(404);
    const unknown = await request(app).get('/api/v1/branches/64b000000000000000000000/slots');
    expect(unknown.status).toBe(404);
    const bad = await request(app).get(`/api/v1/branches/${branch.id}/slots?from=tomorrow`);
    expect(bad.status).toBe(400);
  });
});

describe('booking an appointment', () => {
  it('creates a pending booking and queues an email to the visitor and to the admin', async () => {
    const admin = await createUser({ role: 'admin', email: 'teacher@example.com' });
    const date = dayFromNow(7);
    const branch = await branchWithHours(date, '16:00', '18:00', { name: 'Sector 17' });

    const booked = await book(branch.id, date, '16:30');

    expect(booked).toMatchObject({
      status: 'pending',
      startAt: istMoment(date, '16:30').toISOString(),
      endAt: istMoment(date, '17:00').toISOString(),
      branch: { name: 'Sector 17' },
      // The phone is stored as digits and the email in lowercase.
      visitor: { name: 'Meera Sharma', phone: '9876543210', email: 'meera@example.com' },
      purpose: 'admission',
      canCancel: true,
    });
    expect(booked).not.toHaveProperty('adminNote');

    const stored = await AppointmentModel.findById(booked.id).lean();
    expect(String(stored?.hostUserId)).toBe(admin.id);
    expect(stored?.isActive).toBe(true);
    // Only the hash of the link's secret is kept.
    expect(stored?.manageTokenHashes).toEqual([hashToken(booked.manageToken)]);
    expect(JSON.stringify(stored)).not.toContain(booked.manageToken);

    const [toVisitor] = await emailsTo('meera@example.com');
    expect(toVisitor?.subject).toBe('We got your appointment request');
    expect(tokenIn(toVisitor?.text ?? '')).toBe(booked.manageToken);
    expect(toVisitor?.text).toContain('Sector 17');
    const [toAdmin] = await emailsTo('teacher@example.com');
    expect(toAdmin?.subject).toContain('New appointment request');
    expect(toAdmin?.text).toContain(
      'Meera Sharma (Parent or guardian; 9876543210, meera@example.com)',
    );
    expect(toAdmin?.text).toContain('Student: CBSE, class 9');
  });

  it('gives a slot to exactly one of two people who ask at the same moment', async () => {
    await createUser({ role: 'admin' });
    const date = dayFromNow(7);
    const branch = await branchWithHours(date);
    const startAt = istMoment(date, '16:00').toISOString();
    const person = (name: string, email: string) => ({
      visitor: { name, relation: 'parent', phone: '9876543210', email, board: '', classLevel: '' },
    });

    const results = await Promise.all([
      request(app)
        .post('/api/v1/appointments')
        .send(bookingBody(branch.id, startAt, person('Asha Verma', 'asha@example.com'))),
      request(app)
        .post('/api/v1/appointments')
        .send(bookingBody(branch.id, startAt, person('Ravi Kumar', 'ravi@example.com'))),
    ]);

    expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
    const loser = results.find((res) => res.status === 409);
    expect((loser?.body as Envelope).error).toMatchObject({
      code: 'SLOT_TAKEN',
      message: 'That slot was just taken. Please choose another time.',
    });
    expect(await AppointmentModel.countDocuments({})).toBe(1);
    // Only the winner was sent an email.
    const winner = (await AppointmentModel.findOne({}).lean())?.visitor.email;
    const other = winner === 'asha@example.com' ? 'ravi@example.com' : 'asha@example.com';
    expect(await emailsTo(winner ?? '')).toHaveLength(1);
    expect(await emailsTo(other)).toHaveLength(0);
  });

  it('holds the database to one live booking per moment, whatever the code does', async () => {
    const admin = await createUser({ role: 'admin' });
    const branch = await createBranch();
    const other = await createBranch();
    const startAt = istMoment(dayFromNow(5), '16:00');
    const make = (branchId: string, isActive: boolean, hash: string) =>
      AppointmentModel.create({
        branchId,
        hostUserId: admin.id,
        startAt,
        endAt: new Date(startAt.getTime() + 30 * 60_000),
        visitor: { name: 'A', relation: 'parent', phone: '9876543210', email: 'a@example.com' },
        purpose: 'other',
        status: isActive ? 'pending' : 'cancelled',
        isActive,
        manageTokenHashes: [hash],
      });

    await make(branch.id, true, 'one');
    // The same moment at a different branch is still the same teacher.
    await expect(make(other.id, true, 'two')).rejects.toMatchObject({ code: 11000 });
    // A cancelled booking does not hold the time.
    await expect(make(other.id, false, 'three')).resolves.toBeTruthy();
  });

  it('refuses a time that is taken, and a time that was never on offer', async () => {
    await createUser({ role: 'admin' });
    const date = dayFromNow(7);
    const branch = await branchWithHours(date);
    await book(branch.id, date, '16:00');
    const post = (time: string, day = date) =>
      request(app)
        .post('/api/v1/appointments')
        .send(bookingBody(branch.id, istMoment(day, time).toISOString()));

    const taken = await post('16:00');
    expect(taken.status).toBe(409);
    expect((taken.body as Envelope).error?.code).toBe('SLOT_TAKEN');

    // Outside the hours, off the half-hour grid, on a day without hours, and too soon.
    for (const res of [
      await post('19:00'),
      await post('16:10'),
      await post('16:00', dayFromNow(8)),
    ]) {
      expect(res.status).toBe(409);
      expect((res.body as Envelope).error?.code).toBe('SLOT_UNAVAILABLE');
    }
    const soon = await branchWithHours(today(), '00:00', '23:30');
    const tooSoon = await request(app)
      .post('/api/v1/appointments')
      .send(
        bookingBody(
          soon.id,
          new Date(Math.ceil(Date.now() / (30 * 60_000)) * 30 * 60_000).toISOString(),
        ),
      );
    expect(tooSoon.status).toBe(409);
    expect(await AppointmentModel.countDocuments({})).toBe(1);
  });

  it('checks the form, and quietly drops a form filled in by a bot', async () => {
    await createUser({ role: 'admin' });
    const date = dayFromNow(7);
    const branch = await branchWithHours(date);
    const startAt = istMoment(date, '16:00').toISOString();

    const bad = await request(app)
      .post('/api/v1/appointments')
      .send(
        bookingBody(branch.id, startAt, {
          visitor: {
            name: 'M',
            relation: 'uncle',
            phone: '123',
            email: 'nope',
            board: '',
            classLevel: '',
          },
          purpose: 'chat',
        }),
      );
    expect(bad.status).toBe(400);
    expect(Object.keys((bad.body as Envelope).error?.fields ?? {}).sort()).toEqual([
      'purpose',
      'visitor.email',
      'visitor.name',
      'visitor.phone',
      'visitor.relation',
    ]);

    const bot = await request(app)
      .post('/api/v1/appointments')
      .send(bookingBody(branch.id, startAt, { website: 'http://spam.example' }));
    expect(bot.status).toBe(201);
    expect(await AppointmentModel.countDocuments({})).toBe(0);
    expect(await JobModel.countDocuments({})).toBe(0);

    const unknownBranch = await request(app)
      .post('/api/v1/appointments')
      .send(bookingBody('64b000000000000000000000', startAt));
    expect(unknownBranch.status).toBe(400);
    expect((unknownBranch.body as Envelope).error?.fields).toHaveProperty('branchId');
  });

  it('cannot happen while the academy has no active teacher', async () => {
    const date = dayFromNow(7);
    const branch = await branchWithHours(date);
    const res = await request(app)
      .post('/api/v1/appointments')
      .send(bookingBody(branch.id, istMoment(date, '16:00').toISOString()));
    expect(res.status).toBe(503);
  });
});

describe('the visitor’s manage link', () => {
  it('shows the booking to whoever holds the link, and to nobody else', async () => {
    await createUser({ role: 'admin' });
    const date = dayFromNow(7);
    const branch = await branchWithHours(date);
    const booked = await book(branch.id, date, '16:00');

    const res = await request(app).get(`/api/v1/appointments/manage/${booked.manageToken}`);
    expect(res.status).toBe(200);
    const view = (res.body as Envelope<AppointmentView>).data;
    expect(view).toMatchObject({ id: booked.id, status: 'pending', canCancel: true });
    expect(view).not.toHaveProperty('manageToken');
    expect(view).not.toHaveProperty('adminNote');

    const wrong = await request(app).get(`/api/v1/appointments/manage/${'x'.repeat(43)}`);
    expect(wrong.status).toBe(404);
    const malformed = await request(app).get('/api/v1/appointments/manage/short');
    expect(malformed.status).toBe(400);
  });

  it('lets the visitor cancel, tells both sides, and frees the slot', async () => {
    await createUser({ role: 'admin', email: 'teacher@example.com' });
    const date = dayFromNow(7);
    const branch = await branchWithHours(date, '16:00', '17:00');
    const booked = await book(branch.id, date, '16:00');
    expect(await slotsOf(branch.id, date)).toEqual(['16:30']);
    await JobModel.deleteMany({});

    const res = await request(app)
      .post(`/api/v1/appointments/manage/${booked.manageToken}/cancel`)
      .send({ reason: 'We have to travel that day.' });

    expect(res.status).toBe(200);
    expect((res.body as Envelope<AppointmentView>).data).toMatchObject({
      status: 'cancelled',
      cancelledBy: 'visitor',
      cancelReason: 'We have to travel that day.',
      canCancel: false,
    });
    expect(await slotsOf(branch.id, date)).toEqual(['16:00', '16:30']);
    expect((await emailsTo('meera@example.com'))[0]?.subject).toBe('Your appointment is cancelled');
    const [toAdmin] = await emailsTo('teacher@example.com');
    expect(toAdmin?.subject).toContain('Appointment cancelled');
    expect(toAdmin?.text).toContain('We have to travel that day.');

    // The freed slot can be booked again, and the old link cannot cancel twice.
    await book(branch.id, date, '16:00');
    const again = await request(app)
      .post(`/api/v1/appointments/manage/${booked.manageToken}/cancel`)
      .send({});
    expect(again.status).toBe(409);
    expect((again.body as Envelope).error?.message).toBe('This appointment is already cancelled.');
  });

  it('cannot cancel a meeting whose time has passed', async () => {
    const admin = await createUser({ role: 'admin' });
    const branch = await createBranch();
    const startAt = new Date(Date.now() - 2 * HOUR_MS);
    await AppointmentModel.create({
      branchId: branch.id,
      hostUserId: admin.id,
      startAt,
      endAt: new Date(startAt.getTime() + 30 * 60_000),
      visitor: {
        name: 'Meera',
        relation: 'parent',
        phone: '9876543210',
        email: 'meera@example.com',
      },
      purpose: 'other',
      status: 'confirmed',
      isActive: true,
      manageTokenHashes: [hashToken('p'.repeat(43))],
    });

    const view = await request(app).get(`/api/v1/appointments/manage/${'p'.repeat(43)}`);
    expect((view.body as Envelope<AppointmentView>).data?.canCancel).toBe(false);
    const res = await request(app)
      .post(`/api/v1/appointments/manage/${'p'.repeat(43)}/cancel`)
      .send({});
    expect(res.status).toBe(409);
    expect((res.body as Envelope).error?.code).toBe('CANNOT_CANCEL');
  });
});

describe('the admin’s appointments', () => {
  async function setUp() {
    const token = await adminToken(app);
    const date = dayFromNow(7);
    const branch = await branchWithHours(date, '16:00', '18:00', { name: 'Sector 17' });
    return { token, date, branch };
  }

  // A confirmed meeting that began two hours ago.
  async function pastConfirmed(): Promise<string> {
    const admin = await UserModel.findOne({ role: 'admin' }).lean();
    const branch = await createBranch();
    const startAt = new Date(Date.now() - 2 * HOUR_MS);
    const appointment = await AppointmentModel.create({
      branchId: branch.id,
      hostUserId: admin?._id,
      startAt,
      endAt: new Date(startAt.getTime() + 30 * 60_000),
      visitor: {
        name: 'Meera Sharma',
        relation: 'parent',
        phone: '9876543210',
        email: 'meera@example.com',
      },
      purpose: 'other',
      status: 'confirmed',
      isActive: true,
      manageTokenHashes: [hashToken(`past-${Math.random()}`)],
    });
    return appointment.id;
  }

  it('are listed by status, branch and day, soonest first', async () => {
    const { token, date, branch } = await setUp();
    const later = dayFromNow(9);
    const other = await branchWithHours(later, '10:00', '11:00', { name: 'Phase 7' });
    await book(branch.id, date, '17:00');
    const early = await book(branch.id, date, '16:00');
    await book(other.id, later, '10:00');
    await request(app).post(`/api/v1/admin/appointments/${early.id}/confirm`).set(bearer(token));

    const list = async (query: string): Promise<Envelope<AdminAppointment[]>> =>
      (await request(app).get(`/api/v1/admin/appointments${query}`).set(bearer(token)))
        .body as Envelope<AdminAppointment[]>;

    const all = await list('');
    expect(timesOf(all.data ?? [])).toEqual(['16:00', '17:00', '10:00']);
    expect(all.meta?.total).toBe(3);
    expect(all.data?.[0]).toMatchObject({
      adminNote: '',
      student: null,
      branch: { name: 'Sector 17' },
    });

    expect((await list('?status=pending')).meta?.total).toBe(2);
    expect((await list(`?branchId=${other.id}`)).data?.map((item) => item.branch?.name)).toEqual([
      'Phase 7',
    ]);
    expect(timesOf((await list(`?from=${date}&to=${date}`)).data ?? [])).toEqual([
      '16:00',
      '17:00',
    ]);
    expect(timesOf((await list('?order=desc&limit=1')).data ?? [])).toEqual(['10:00']);
  });

  it('are for the admin only', async () => {
    const student = await createUser();
    const { accessToken } = await signIn(app, student.username);
    expect((await request(app).get('/api/v1/admin/appointments')).status).toBe(401);
    expect(
      (await request(app).get('/api/v1/admin/appointments').set(bearer(accessToken))).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post('/api/v1/admin/appointments/64b000000000000000000000/confirm')
          .set(bearer(accessToken))
      ).status,
    ).toBe(403);
  });

  it('when confirmed, email the visitor a working link and write an audit entry', async () => {
    const { token, date, branch } = await setUp();
    const booked = await book(branch.id, date, '16:00');
    await JobModel.deleteMany({});

    const res = await request(app)
      .post(`/api/v1/admin/appointments/${booked.id}/confirm`)
      .set(bearer(token));

    expect(res.status).toBe(200);
    expect((res.body as Envelope<AdminAppointment>).data?.status).toBe('confirmed');
    const [email] = await emailsTo('meera@example.com');
    expect(email?.subject).toBe('Your appointment is confirmed');
    expect(email?.text).toContain('Sector 17');
    // The link in this email is a new one, and both links work.
    const newToken = tokenIn(email?.text ?? '');
    expect(newToken).not.toBe(booked.manageToken);
    for (const link of [newToken, booked.manageToken]) {
      const view = await request(app).get(`/api/v1/appointments/manage/${link}`);
      expect((view.body as Envelope<AppointmentView>).data?.status).toBe('confirmed');
    }
    const audit = await AuditLogModel.findOne({ action: 'appointment.confirmed' }).lean();
    expect(audit?.summary).toContain('Meera Sharma');

    const twice = await request(app)
      .post(`/api/v1/admin/appointments/${booked.id}/confirm`)
      .set(bearer(token));
    expect(twice.status).toBe(409);
    expect((twice.body as Envelope).error?.code).toBe('INVALID_STATE');
  });

  it('can be cancelled with a reason, which the visitor is sent', async () => {
    const { token, date, branch } = await setUp();
    const booked = await book(branch.id, date, '16:00');
    await JobModel.deleteMany({});
    const cancel = (body: object) =>
      request(app)
        .post(`/api/v1/admin/appointments/${booked.id}/cancel`)
        .set(bearer(token))
        .send(body);

    expect((await cancel({ reason: '' })).status).toBe(400);

    const res = await cancel({ reason: 'The teacher is unwell that day.' });
    expect(res.status).toBe(200);
    expect((res.body as Envelope<AdminAppointment>).data).toMatchObject({
      status: 'cancelled',
      cancelledBy: 'admin',
      cancelReason: 'The teacher is unwell that day.',
    });
    const [email] = await emailsTo('meera@example.com');
    expect(email?.subject).toBe('Your appointment is cancelled');
    expect(email?.text).toContain('The teacher is unwell that day.');
    expect(await slotsOf(branch.id, date)).toContain('16:00');
    expect((await cancel({ reason: 'Again, to be sure.' })).status).toBe(409);
  });

  it('can be marked completed or not attended only after the meeting time', async () => {
    const { token, date, branch } = await setUp();
    const future = await book(branch.id, date, '16:00');
    await request(app).post(`/api/v1/admin/appointments/${future.id}/confirm`).set(bearer(token));

    const early = await request(app)
      .post(`/api/v1/admin/appointments/${future.id}/complete`)
      .set(bearer(token));
    expect(early.status).toBe(409);
    expect((early.body as Envelope).error?.code).toBe('TOO_EARLY');

    const done = await request(app)
      .post(`/api/v1/admin/appointments/${await pastConfirmed()}/complete`)
      .set(bearer(token));
    expect((done.body as Envelope<AdminAppointment>).data?.status).toBe('completed');

    const missedId = await pastConfirmed();
    const missed = await request(app)
      .post(`/api/v1/admin/appointments/${missedId}/no-show`)
      .set(bearer(token));
    expect((missed.body as Envelope<AdminAppointment>).data?.status).toBe('no_show');
    // A closed meeting no longer holds its time.
    expect((await AppointmentModel.findById(missedId).lean())?.isActive).toBe(false);

    // A pending booking was never confirmed, so it cannot be completed.
    const pending = await book(branch.id, date, '17:00');
    const notYet = await request(app)
      .post(`/api/v1/admin/appointments/${pending.id}/complete`)
      .set(bearer(token));
    expect(notYet.status).toBe(409);
    expect(
      await AuditLogModel.countDocuments({ action: /^appointment\.(completed|no_show)$/ }),
    ).toBe(2);
  });

  it('carry a private note that the visitor never sees', async () => {
    const { token, date, branch } = await setUp();
    const booked = await book(branch.id, date, '16:00');

    const res = await request(app)
      .patch(`/api/v1/admin/appointments/${booked.id}`)
      .set(bearer(token))
      .send({ adminNote: 'Sibling already studies with us.' });
    expect((res.body as Envelope<AdminAppointment>).data?.adminNote).toBe(
      'Sibling already studies with us.',
    );
    const view = await request(app).get(`/api/v1/appointments/manage/${booked.manageToken}`);
    expect(JSON.stringify(view.body)).not.toContain('Sibling');
  });

  it('are counted per day for the calendar, by the date in India', async () => {
    const { token, date, branch } = await setUp();
    const first = await book(branch.id, date, '16:00');
    await book(branch.id, date, '16:30');
    await request(app).post(`/api/v1/admin/appointments/${first.id}/confirm`).set(bearer(token));
    // 5 am in India is the evening before in UTC. It must count for the Indian day.
    const dawn = dayFromNow(10);
    const dawnBranch = await branchWithHours(dawn, '05:00', '06:00');
    const cancelled = await book(dawnBranch.id, dawn, '05:00');
    await request(app)
      .post(`/api/v1/admin/appointments/${cancelled.id}/cancel`)
      .set(bearer(token))
      .send({ reason: 'Too early in the day.' });

    const res = await request(app)
      .get(`/api/v1/admin/appointments/calendar?from=${today()}&to=${dayFromNow(30)}`)
      .set(bearer(token));
    expect((res.body as Envelope<AppointmentCalendarDay[]>).data).toEqual([
      { date, pending: 1, confirmed: 1, closed: 0 },
      { date: dawn, pending: 0, confirmed: 0, closed: 1 },
    ]);

    const tooLong = await request(app)
      .get(`/api/v1/admin/appointments/calendar?from=${today()}&to=${dayFromNow(120)}`)
      .set(bearer(token));
    expect(tooLong.status).toBe(400);
  });

  it('stop a branch with an open appointment from being deleted', async () => {
    const { token, date, branch } = await setUp();
    const booked = await book(branch.id, date, '16:00');

    const refused = await request(app)
      .delete(`/api/v1/admin/branches/${branch.id}`)
      .set(bearer(token));
    expect(refused.status).toBe(409);
    expect((refused.body as Envelope).error?.code).toBe('BRANCH_HAS_APPOINTMENTS');

    await request(app)
      .post(`/api/v1/admin/appointments/${booked.id}/cancel`)
      .set(bearer(token))
      .send({ reason: 'This branch is closing.' });
    const allowed = await request(app)
      .delete(`/api/v1/admin/branches/${branch.id}`)
      .set(bearer(token));
    expect(allowed.status).toBe(200);
    // The old booking is still listed, without its branch.
    const list = await request(app).get('/api/v1/admin/appointments').set(bearer(token));
    expect((list.body as Envelope<AdminAppointment[]>).data?.[0]?.branch).toBeNull();
  });
});

describe('reminder emails', () => {
  async function confirmedAt(
    startAt: Date,
    status: AppointmentStatus = 'confirmed',
  ): Promise<string> {
    const admin =
      (await UserModel.findOne({ role: 'admin' }).lean()) ?? (await createUser({ role: 'admin' }));
    const branch = await createBranch({ name: 'Sector 17' });
    const appointment = await AppointmentModel.create({
      branchId: branch.id,
      hostUserId: admin._id,
      startAt,
      endAt: new Date(startAt.getTime() + 30 * 60_000),
      visitor: {
        name: 'Meera Sharma',
        relation: 'parent',
        phone: '9876543210',
        email: 'meera@example.com',
      },
      purpose: 'other',
      status,
      isActive: status === 'confirmed' || status === 'pending',
      manageTokenHashes: [hashToken(`reminder-${Math.random()}`)],
    });
    return appointment.id;
  }

  it('go once to each confirmed meeting in the next 24 hours', async () => {
    const now = new Date('2026-12-07T04:30:00.000Z');
    const due = await confirmedAt(new Date(now.getTime() + 20 * HOUR_MS));
    await confirmedAt(new Date(now.getTime() + 30 * HOUR_MS));
    await confirmedAt(new Date(now.getTime() + 5 * HOUR_MS), 'pending');
    await confirmedAt(new Date(now.getTime() + 6 * HOUR_MS), 'cancelled');
    await confirmedAt(new Date(now.getTime() - HOUR_MS));

    expect(await sendDueReminders(now)).toBe(1);
    const [email] = await emailsTo('meera@example.com');
    expect(email?.subject).toBe('Reminder: your appointment at The Study Shack');
    expect(email?.text).toContain('Sector 17');
    // The reminder's own link opens the booking.
    const view = await request(app).get(
      `/api/v1/appointments/manage/${tokenIn(email?.text ?? '')}`,
    );
    expect((view.body as Envelope<AppointmentView>).data?.id).toBe(due);

    // Running it again sends nothing more.
    expect(await sendDueReminders(now)).toBe(0);
    expect(await JobModel.countDocuments({})).toBe(1);

    // Six hours later the second meeting has come within a day.
    expect(await sendDueReminders(new Date(now.getTime() + 7 * HOUR_MS))).toBe(1);
  });

  it('are skipped when the meeting was confirmed less than a day ahead', async () => {
    const token = await adminToken(app);
    const id = await confirmedAt(new Date(Date.now() + 10 * HOUR_MS), 'pending');
    await request(app).post(`/api/v1/admin/appointments/${id}/confirm`).set(bearer(token));
    await JobModel.deleteMany({});

    // The confirmation email was sent a moment ago and says the same thing.
    expect(await sendDueReminders()).toBe(0);

    const farId = await confirmedAt(new Date(Date.now() + 3 * DAY_MS), 'pending');
    await request(app).post(`/api/v1/admin/appointments/${farId}/confirm`).set(bearer(token));
    expect((await AppointmentModel.findById(farId).lean())?.reminderSentAt).toBeNull();
  });
});

describe('a signed-in student’s appointments', () => {
  it('are booked under their own login and listed only to them', async () => {
    await createUser({ role: 'admin' });
    const student = await createUser({ name: 'Arjun Mehta' });
    const other = await createUser();
    const mine = await signIn(app, student.username);
    const theirs = await signIn(app, other.username);
    const date = dayFromNow(7);
    const branch = await branchWithHours(date);

    const res = await request(app)
      .post('/api/v1/me/appointments')
      .set(bearer(mine.accessToken))
      // An attempt to book in someone else's name is ignored: the login decides.
      .send({
        ...bookingBody(branch.id, istMoment(date, '16:00').toISOString()),
        studentUserId: other.id,
      });
    expect(res.status).toBe(201);
    const booked = (res.body as Envelope<AppointmentBooked>).data;
    expect(String((await AppointmentModel.findById(booked?.id).lean())?.studentUserId)).toBe(
      student.id,
    );

    // A visitor's booking, with no login, belongs to no student.
    await book(branch.id, date, '16:30');

    const myList = await request(app).get('/api/v1/me/appointments').set(bearer(mine.accessToken));
    expect((myList.body as Envelope<AppointmentView[]>).data?.map((item) => item.id)).toEqual([
      booked?.id,
    ]);
    const theirList = await request(app)
      .get('/api/v1/me/appointments')
      .set(bearer(theirs.accessToken));
    expect((theirList.body as Envelope<AppointmentView[]>).data).toEqual([]);

    // The admin sees who booked it.
    const admin = await adminToken(app);
    const adminList = await request(app).get('/api/v1/admin/appointments').set(bearer(admin));
    expect((adminList.body as Envelope<AdminAppointment[]>).data?.[0]?.student).toMatchObject({
      name: 'Arjun Mehta',
      username: student.username,
    });
  });

  it('can be cancelled by that student, and by no other', async () => {
    await createUser({ role: 'admin' });
    const student = await createUser();
    const other = await createUser();
    const mine = await signIn(app, student.username);
    const theirs = await signIn(app, other.username);
    const date = dayFromNow(7);
    const branch = await branchWithHours(date);
    const res = await request(app)
      .post('/api/v1/me/appointments')
      .set(bearer(mine.accessToken))
      .send(bookingBody(branch.id, istMoment(date, '16:00').toISOString()));
    const id = (res.body as Envelope<AppointmentBooked>).data?.id ?? '';

    const stranger = await request(app)
      .post(`/api/v1/me/appointments/${id}/cancel`)
      .set(bearer(theirs.accessToken))
      .send({});
    expect(stranger.status).toBe(404);

    const own = await request(app)
      .post(`/api/v1/me/appointments/${id}/cancel`)
      .set(bearer(mine.accessToken))
      .send({ reason: 'Exam that day.' });
    expect((own.body as Envelope<AppointmentView>).data).toMatchObject({
      status: 'cancelled',
      cancelledBy: 'visitor',
    });
  });

  it('bring news to the teacher’s notifications, and to the student’s own', async () => {
    const admin = await adminToken(app);
    const student = await createUser({ name: 'Arjun Mehta' });
    const mine = await signIn(app, student.username);
    const date = dayFromNow(7);
    const branch = await branchWithHours(date, '16:00', '18:00', { name: 'Sector 17' });
    const eventsOf = async (token: string): Promise<Array<string | null>> => {
      const res = await request(app).get('/api/v1/me/notifications').set(bearer(token));
      return ((res.body as Envelope<InboxItem[]>).data ?? []).map((item) => item.event).reverse();
    };
    const bookAsStudent = async (time: string): Promise<string> => {
      const res = await request(app)
        .post('/api/v1/me/appointments')
        .set(bearer(mine.accessToken))
        .send(bookingBody(branch.id, istMoment(date, time).toISOString()));
      return (res.body as Envelope<AppointmentBooked>).data?.id ?? '';
    };

    // A request tells the teacher. The student who asked is told nothing yet.
    const first = await bookAsStudent('16:00');
    expect(await eventsOf(admin)).toEqual(['appointment.requested']);
    expect(await eventsOf(mine.accessToken)).toEqual([]);

    // Confirmed and then cancelled by the teacher: the student hears of both.
    await request(app).post(`/api/v1/admin/appointments/${first}/confirm`).set(bearer(admin));
    await request(app)
      .post(`/api/v1/admin/appointments/${first}/cancel`)
      .set(bearer(admin))
      .send({ reason: 'The teacher is away that day.' });
    const inbox = await request(app).get('/api/v1/me/notifications').set(bearer(mine.accessToken));
    const items = ((inbox.body as Envelope<InboxItem[]>).data ?? []).reverse();
    expect(items.map((item) => item.event)).toEqual([
      'appointment.confirmed',
      'appointment.cancelled',
    ]);
    expect(items[0]?.link).toBe('/student/appointments');
    expect(items[0]?.body).toContain('Sector 17');
    expect(items[1]?.body).toContain('The teacher is away that day.');

    // Cancelled by the student: the teacher hears of it.
    const second = await bookAsStudent('16:30');
    await request(app)
      .post(`/api/v1/me/appointments/${second}/cancel`)
      .set(bearer(mine.accessToken))
      .send({ reason: 'Exam that day.' });
    expect(await eventsOf(admin)).toEqual([
      'appointment.requested',
      'appointment.requested',
      'appointment.cancelled',
    ]);

    // A visitor without a login gets emails only: no inbox item belongs to nobody.
    const visitor = await book(branch.id, date, '17:00');
    await request(app).post(`/api/v1/admin/appointments/${visitor.id}/confirm`).set(bearer(admin));
    expect(await eventsOf(mine.accessToken)).toHaveLength(2);
  });

  it('are not for visitors or the admin', async () => {
    const admin = await adminToken(app);
    expect((await request(app).get('/api/v1/me/appointments')).status).toBe(401);
    expect((await request(app).get('/api/v1/me/appointments').set(bearer(admin))).status).toBe(403);
  });
});
