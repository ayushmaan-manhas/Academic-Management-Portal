import { Types, type ClientSession, type QueryFilter } from 'mongoose';
import {
  APPOINTMENT_PURPOSE_LABELS,
  APPOINTMENT_RELATION_LABELS,
  appointmentSchema,
  type AdminAppointment,
  type AdminAppointmentListQuery,
  type AdminCancelInput,
  type Appointment as AppointmentView,
  type AppointmentBooked,
  type AppointmentBookingInput,
  type AppointmentCalendarDay,
  type AppointmentCalendarQuery,
  type AppointmentNoteInput,
  type AppointmentStatus,
  type BranchSlots,
  type SlotsQuery,
  type VisitorCancelInput,
} from '@study-shack/shared';
import { getEnv } from '../../config/env.js';
import { enqueueEmail } from '../../jobs/queue.js';
import type { PageMeta } from '../../lib/api-response.js';
import { AppError } from '../../lib/app-error.js';
import {
  addDays,
  DAY_MS,
  formatIstDateTime,
  istDateOf,
  istDayEnd,
  istMoment,
} from '../../lib/dates.js';
import {
  appointmentAdminEmail,
  appointmentCancelledAdminEmail,
  appointmentCancelledEmail,
  appointmentConfirmedEmail,
  appointmentReminderEmail,
  appointmentRequestedEmail,
  type AppointmentMailDetails,
} from '../../lib/mail/templates.js';
import type { RequestInfo } from '../../lib/request-info.js';
import { hashToken, randomToken } from '../../lib/secure-tokens.js';
import { afterCommit, withTransaction } from '../../lib/with-transaction.js';
import { realtime } from '../../realtime/hub.js';
import { recordAudit } from '../audit/audit.service.js';
import { BranchModel, type Branch } from '../branches/branch.model.js';
import type { Actor } from '../branches/branch.service.js';
import {
  notifyAdmins,
  notifyUser,
  pushAdminCounts,
  type SystemMessage,
} from '../notifications/notification.service.js';
import { getAppointmentRules } from '../settings/settings.service.js';
import { UserModel } from '../users/user.model.js';
import { AppointmentModel, type Appointment } from './appointment.model.js';
import { bookableDays, generateSlots, type TimeRange } from './slots.js';

type StoredAppointment = Appointment & { _id: unknown };
type StoredBranch = Pick<Branch, 'name' | 'slug' | 'address' | 'phone'> & { _id: unknown };

// The calendar never asks for more than about two months at once.
const MAX_CALENDAR_DAYS = 62;

const notFound = (): AppError =>
  new AppError(404, 'APPOINTMENT_NOT_FOUND', 'This appointment was not found.');
const branchNotFound = (): AppError =>
  new AppError(404, 'BRANCH_NOT_FOUND', 'This branch was not found.');
const slotTaken = (): AppError =>
  new AppError(409, 'SLOT_TAKEN', 'That slot was just taken. Please choose another time.');
const slotUnavailable = (): AppError =>
  new AppError(
    409,
    'SLOT_UNAVAILABLE',
    'That time can no longer be booked. Please choose another.',
  );

// MongoDB's "a unique index already has this value" error.
function isDuplicateKeyError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 11000;
}

// ---------- Helpers ----------

// The teacher whose time is being booked: the academy's (oldest) active admin.
async function findHostId(): Promise<Types.ObjectId> {
  const host = await UserModel.findOne({ role: 'admin', status: 'active' }, { _id: 1 })
    .sort({ createdAt: 1 })
    .lean();
  if (!host) {
    throw new AppError(
      503,
      'BOOKING_UNAVAILABLE',
      'Online booking is not available right now. Please call the branch.',
    );
  }
  return host._id;
}

async function adminEmailAddresses(): Promise<string[]> {
  const admins = await UserModel.find(
    { role: 'admin', status: 'active', email: { $type: 'string' } },
    { email: 1 },
  ).lean();
  return admins.flatMap((admin) => (admin.email ? [admin.email] : []));
}

// Every live booking of the teacher that touches this stretch of time, at any branch.
async function busyRanges(hostId: Types.ObjectId, from: Date, to: Date): Promise<TimeRange[]> {
  return AppointmentModel.find(
    { hostUserId: hostId, isActive: true, startAt: { $lt: to }, endAt: { $gt: from } },
    { startAt: 1, endAt: 1, _id: 0 },
  ).lean();
}

function addressLine(branch: StoredBranch): string {
  const { line1, area, city, pincode } = branch.address;
  return `${line1}, ${area}, ${city} ${pincode}`;
}

function mailDetails(
  appointment: Pick<Appointment, 'startAt'>,
  branch: StoredBranch | null,
): AppointmentMailDetails {
  return {
    when: formatIstDateTime(appointment.startAt),
    branchName: branch?.name ?? 'our branch',
    branchAddress: branch ? addressLine(branch) : 'please call us for the address',
    branchPhone: branch?.phone ?? '',
  };
}

const manageLink = (token: string): string => `${getEnv().WEB_ORIGIN}/appointments/manage/${token}`;
const adminLink = (): string => `${getEnv().WEB_ORIGIN}/admin/appointments`;
const bookLink = (): string => `${getEnv().WEB_ORIGIN}/book`;

const BRANCH_FIELDS = { name: 1, slug: 1, address: 1, phone: 1 } as const;

// Once the change is saved, tells the screens that show this booking to load it again:
// the admin's lists, and the student's own list when a signed-in student booked it.
function announceChange(
  appointment: Pick<StoredAppointment, '_id' | 'studentUserId'>,
  session: ClientSession,
): void {
  afterCommit(session, () => {
    const change = { id: String(appointment._id) };
    realtime.toAdmins('appointment:updated', change);
    if (appointment.studentUserId) {
      realtime.toUser(String(appointment.studentUserId), 'appointment:updated', change);
    }
  });
}

// A booking made by a signed-in student also shows its news in their notifications.
// A visitor has no account, and hears by email only.
async function tellStudent(
  appointment: Pick<StoredAppointment, 'studentUserId'>,
  message: Omit<SystemMessage, 'link'>,
  session: ClientSession,
): Promise<void> {
  if (!appointment.studentUserId) return;
  const user = await UserModel.findOne(
    { _id: appointment.studentUserId, status: 'active' },
    { name: 1 },
  )
    .session(session)
    .lean();
  if (user) await notifyUser(user, { ...message, link: '/student/appointments' }, session);
}

async function branchOf(appointment: Pick<Appointment, 'branchId'>): Promise<StoredBranch | null> {
  return BranchModel.findById(appointment.branchId, BRANCH_FIELDS).lean();
}

// Turns stored bookings into what the screens show, looking up branches and students once.
async function present(items: StoredAppointment[], now: Date): Promise<AdminAppointment[]> {
  const branchIds = [...new Set(items.map((item) => String(item.branchId)))];
  const studentIds = [
    ...new Set(items.flatMap((item) => (item.studentUserId ? [String(item.studentUserId)] : []))),
  ];
  const [branches, students] = await Promise.all([
    BranchModel.find({ _id: { $in: branchIds } }, BRANCH_FIELDS).lean(),
    UserModel.find({ _id: { $in: studentIds } }, { name: 1, username: 1 }).lean(),
  ]);
  const branchById = new Map(branches.map((branch) => [String(branch._id), branch]));
  const studentById = new Map(students.map((student) => [String(student._id), student]));

  return items.map((item) => {
    const branch = branchById.get(String(item.branchId));
    const student = item.studentUserId ? studentById.get(String(item.studentUserId)) : undefined;
    return {
      id: String(item._id),
      status: item.status,
      startAt: item.startAt.toISOString(),
      endAt: item.endAt.toISOString(),
      branch: branch
        ? {
            id: String(branch._id),
            slug: branch.slug,
            name: branch.name,
            addressLine: addressLine(branch),
            city: branch.address.city,
            phone: branch.phone,
          }
        : null,
      visitor: {
        name: item.visitor.name,
        relation: item.visitor.relation,
        phone: item.visitor.phone,
        email: item.visitor.email,
        board: item.visitor.board,
        classLevel: item.visitor.classLevel,
      },
      purpose: item.purpose,
      message: item.message,
      cancelReason: item.cancelReason ?? null,
      cancelledBy: item.cancelledBy ?? null,
      canCancel: item.isActive && item.startAt > now,
      createdAt: item.createdAt.toISOString(),
      adminNote: item.adminNote,
      student: student
        ? { id: String(student._id), name: student.name, username: student.username }
        : null,
      updatedAt: item.updatedAt.toISOString(),
    };
  });
}

// Drops what only the admin may see. Parsing with the visitor's schema keeps exactly
// the fields that schema lists, so a field added to the admin's view later cannot leak.
function toVisitorView(view: AdminAppointment): AppointmentView {
  return appointmentSchema.parse(view);
}

async function presentOne(item: StoredAppointment, now: Date): Promise<AdminAppointment> {
  const [view] = await present([item], now);
  if (!view) throw notFound();
  return view;
}

// ---------- Free slots ----------

// GET /branches/:id/slots: the times a visitor can still book at this branch.
export async function getBranchSlots(
  branchId: string,
  query: SlotsQuery,
  now: Date = new Date(),
): Promise<BranchSlots> {
  const branch = await BranchModel.findOne(
    { _id: branchId, isActive: true },
    { appointmentHours: 1 },
  ).lean();
  if (!branch) throw branchNotFound();

  const [rules, hostId] = await Promise.all([getAppointmentRules(), findHostId()]);
  const range = bookableDays(now, rules);
  const busy = await busyRanges(hostId, istMoment(range.from), istDayEnd(range.to));
  const days = generateSlots({
    weekly: branch.appointmentHours?.weekly ?? [],
    blockedDates: branch.appointmentHours?.blockedDates ?? [],
    rules,
    busy,
    now,
    from: query.from,
    to: query.to,
  });

  return {
    slotMinutes: rules.slotMinutes,
    minNoticeHours: rules.minNoticeHours,
    from: range.from,
    to: range.to,
    days: days.map((day) => ({
      date: day.date,
      blockedReason: day.blockedReason,
      slots: day.slots.map((slot) => ({
        startAt: slot.startAt.toISOString(),
        endAt: slot.endAt.toISOString(),
      })),
    })),
  };
}

// ---------- Booking ----------

interface BookingOptions {
  // Set when a signed-in student books. It comes from their login, never from the form.
  studentUserId?: string;
  now?: Date;
}

// Creates a booking as `pending`, and queues an email to the visitor (with their
// private manage link) and one to the admin. Returns null for a form filled by a bot.
export async function bookAppointment(
  input: AppointmentBookingInput,
  info: RequestInfo,
  options: BookingOptions = {},
): Promise<AppointmentBooked | null> {
  // The honeypot field is invisible to people. See submitContactMessage.
  if (input.website && input.website.trim() !== '') return null;

  const now = options.now ?? new Date();
  const branch = await BranchModel.findOne(
    { _id: input.branchId, isActive: true },
    { ...BRANCH_FIELDS, appointmentHours: 1 },
  ).lean();
  if (!branch) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', {
      branchId: ['Choose a branch from the list.'],
    });
  }

  const [rules, hostId, adminEmails] = await Promise.all([
    getAppointmentRules(),
    findHostId(),
    adminEmailAddresses(),
  ]);

  // The time must be one of the slots this branch really offers right now. Working
  // the slots out again here is what enforces the hours, the blocked days, the notice
  // and the booking window: nothing the browser sends is trusted.
  const startAt = new Date(input.startAt);
  const date = istDateOf(startAt);
  const busy = await busyRanges(hostId, istMoment(date), istDayEnd(date));
  const hours = {
    weekly: branch.appointmentHours?.weekly ?? [],
    blockedDates: branch.appointmentHours?.blockedDates ?? [],
    rules,
    now,
    from: date,
    to: date,
  };
  const isSameMoment = (slot: TimeRange): boolean => slot.startAt.getTime() === startAt.getTime();
  const slot = generateSlots({ ...hours, busy })
    .flatMap((day) => day.slots)
    .find(isSameMoment);
  if (!slot) {
    // Offered if nobody had booked it? Then somebody has. Otherwise it was never on offer.
    const offered = generateSlots({ ...hours, busy: [] })
      .flatMap((day) => day.slots)
      .some(isSameMoment);
    throw offered ? slotTaken() : slotUnavailable();
  }

  const details = mailDetails({ startAt: slot.startAt }, branch);
  let token = '';
  let created: StoredAppointment;
  try {
    created = await withTransaction(async (session) => {
      // A new secret on each attempt: the transaction may be run again by the driver.
      token = randomToken();
      const [appointment] = await AppointmentModel.create(
        [
          {
            branchId: branch._id,
            hostUserId: hostId,
            startAt: slot.startAt,
            endAt: slot.endAt,
            visitor: input.visitor,
            purpose: input.purpose,
            message: input.message,
            studentUserId: options.studentUserId ?? null,
            status: 'pending',
            isActive: true,
            manageTokenHashes: [hashToken(token)],
            ip: info.ip,
          },
        ],
        { session },
      );
      if (!appointment) throw new Error('The appointment was not created.');

      await notifyAdmins(
        {
          event: 'appointment.requested',
          title: 'New appointment request',
          body: `${input.visitor.name} asked to meet on ${details.when} at ${details.branchName}.`,
          link: '/admin/appointments',
        },
        session,
      );
      announceChange(appointment, session);

      await enqueueEmail(
        appointmentRequestedEmail({
          to: [input.visitor.email],
          name: input.visitor.name,
          details,
          manageLink: manageLink(token),
        }),
        session,
      );
      if (adminEmails.length > 0) {
        const student = [input.visitor.board, input.visitor.classLevel]
          .filter((part) => part !== '')
          .join(', class ');
        await enqueueEmail(
          appointmentAdminEmail({
            to: adminEmails,
            visitorName: input.visitor.name,
            visitorPhone: input.visitor.phone,
            visitorEmail: input.visitor.email,
            relation: APPOINTMENT_RELATION_LABELS[input.visitor.relation],
            studentDetails: student === '' ? null : student,
            purpose: APPOINTMENT_PURPOSE_LABELS[input.purpose],
            message: input.message,
            details,
            link: adminLink(),
          }),
          session,
        );
      }
      return appointment.toObject();
    });
  } catch (error) {
    // Someone else's booking for the same moment was saved first. The unique index
    // refused ours, which is exactly what it is there for.
    if (isDuplicateKeyError(error)) throw slotTaken();
    throw error;
  }

  return { ...toVisitorView(await presentOne(created, now)), manageToken: token };
}

// ---------- The visitor's manage link ----------

async function findByToken(token: string): Promise<StoredAppointment> {
  const appointment = await AppointmentModel.findOne({
    manageTokenHashes: hashToken(token),
  }).lean();
  if (!appointment) throw notFound();
  return appointment;
}

export async function getAppointmentByToken(
  token: string,
  now: Date = new Date(),
): Promise<AppointmentView> {
  return toVisitorView(await presentOne(await findByToken(token), now));
}

const CLOSED_WORDS: Record<AppointmentStatus, string> = {
  pending: 'waiting for confirmation',
  confirmed: 'confirmed',
  cancelled: 'already cancelled',
  completed: 'already over',
  no_show: 'already over',
};

// Cancels a live booking on behalf of the person who made it, and tells both sides.
async function cancelAsVisitor(
  filter: QueryFilter<Appointment>,
  input: VisitorCancelInput,
  now: Date,
): Promise<AppointmentView> {
  const adminEmails = await adminEmailAddresses();
  const reason = input.reason === '' ? null : input.reason;

  const cancelled = await withTransaction(async (session) => {
    const updated = await AppointmentModel.findOneAndUpdate(
      { ...filter, isActive: true, startAt: { $gt: now } },
      {
        $set: {
          status: 'cancelled',
          isActive: false,
          cancelReason: reason,
          cancelledBy: 'visitor',
        },
      },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) {
      const existing = await AppointmentModel.findOne(filter, { status: 1 }, { session }).lean();
      if (!existing) throw notFound();
      throw new AppError(
        409,
        'CANNOT_CANCEL',
        existing.status === 'pending' || existing.status === 'confirmed'
          ? 'The meeting time has passed, so it can no longer be cancelled here.'
          : `This appointment is ${CLOSED_WORDS[existing.status]}.`,
      );
    }

    const details = mailDetails(updated, await branchOf(updated));
    await notifyAdmins(
      {
        event: 'appointment.cancelled',
        title: 'Appointment cancelled',
        body: `${updated.visitor.name} cancelled the meeting on ${details.when} at ${details.branchName}.`,
        link: '/admin/appointments',
      },
      session,
    );
    announceChange(updated, session);
    await enqueueEmail(
      appointmentCancelledEmail({
        to: [updated.visitor.email],
        name: updated.visitor.name,
        details,
        cancelledBy: 'visitor',
        reason,
        bookLink: bookLink(),
      }),
      session,
    );
    if (adminEmails.length > 0) {
      await enqueueEmail(
        appointmentCancelledAdminEmail({
          to: adminEmails,
          visitorName: updated.visitor.name,
          details,
          reason,
          link: adminLink(),
        }),
        session,
      );
    }
    return updated;
  });
  return toVisitorView(await presentOne(cancelled, now));
}

export async function cancelAppointmentByToken(
  token: string,
  input: VisitorCancelInput,
  now: Date = new Date(),
): Promise<AppointmentView> {
  return cancelAsVisitor({ manageTokenHashes: hashToken(token) }, input, now);
}

// ---------- A signed-in student's own bookings ----------

export async function listMyAppointments(
  userId: string,
  now: Date = new Date(),
): Promise<AppointmentView[]> {
  const items = await AppointmentModel.find({ studentUserId: userId })
    .sort({ startAt: -1 })
    .limit(50)
    .lean();
  return (await present(items, now)).map(toVisitorView);
}

export async function cancelMyAppointment(
  userId: string,
  id: string,
  input: VisitorCancelInput,
  now: Date = new Date(),
): Promise<AppointmentView> {
  // Both conditions together: a student can only ever reach their own booking.
  return cancelAsVisitor({ _id: id, studentUserId: userId }, input, now);
}

// ---------- Admin ----------

export async function listAdminAppointments(
  query: AdminAppointmentListQuery,
  now: Date = new Date(),
): Promise<{ items: AdminAppointment[]; meta: PageMeta }> {
  const filter: QueryFilter<Appointment> = {};
  if (query.branchId) filter.branchId = query.branchId;
  if (query.status) filter.status = query.status;
  if (query.from || query.to) {
    filter.startAt = {
      ...(query.from ? { $gte: istMoment(query.from) } : {}),
      ...(query.to ? { $lt: istDayEnd(query.to) } : {}),
    };
  }

  const [items, total] = await Promise.all([
    AppointmentModel.find(filter)
      .sort({ startAt: query.order === 'desc' ? -1 : 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    AppointmentModel.countDocuments(filter),
  ]);
  return {
    items: await present(items, now),
    meta: { page: query.page, limit: query.limit, total },
  };
}

// How many bookings each day has, for the admin's calendar.
export async function getAppointmentCalendar(
  query: AppointmentCalendarQuery,
): Promise<AppointmentCalendarDay[]> {
  if (addDays(query.from, MAX_CALENDAR_DAYS) < query.to) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', {
      to: [`Ask for at most ${MAX_CALENDAR_DAYS} days at a time.`],
    });
  }

  // Group by the calendar day in India, not the UTC day: a 5 am meeting in India is
  // still "yesterday" in UTC.
  const rows = await AppointmentModel.aggregate<{
    _id: { date: string; status: AppointmentStatus };
    count: number;
  }>([
    {
      $match: {
        startAt: { $gte: istMoment(query.from), $lt: istDayEnd(query.to) },
        ...(query.branchId ? { branchId: new Types.ObjectId(query.branchId) } : {}),
      },
    },
    {
      $group: {
        _id: {
          date: {
            $dateToString: { date: '$startAt', format: '%Y-%m-%d', timezone: 'Asia/Kolkata' },
          },
          status: '$status',
        },
        count: { $sum: 1 },
      },
    },
  ]);

  const days = new Map<string, AppointmentCalendarDay>();
  for (const row of rows) {
    const day = days.get(row._id.date) ?? {
      date: row._id.date,
      pending: 0,
      confirmed: 0,
      closed: 0,
    };
    if (row._id.status === 'pending') day.pending += row.count;
    else if (row._id.status === 'confirmed') day.confirmed += row.count;
    else day.closed += row.count;
    days.set(row._id.date, day);
  }
  return [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
}

// Explains why a change could not be made: the booking is gone, or in the wrong state.
async function refuse(id: string, session: ClientSession, tooEarly = false): Promise<never> {
  const existing = await AppointmentModel.findById(id, { status: 1 }, { session }).lean();
  if (!existing) throw notFound();
  if (tooEarly && existing.status === 'confirmed') {
    throw new AppError(409, 'TOO_EARLY', 'You can mark this once the meeting time has passed.');
  }
  throw new AppError(
    409,
    'INVALID_STATE',
    `This appointment is ${CLOSED_WORDS[existing.status]}, so that cannot be done.`,
  );
}

// pending → confirmed. The visitor gets an email.
export async function confirmAppointment(
  id: string,
  actor: Actor,
  now: Date = new Date(),
): Promise<AdminAppointment> {
  const confirmed = await withTransaction(async (session) => {
    const token = randomToken();
    // With less than a day to go, this email is the reminder. Marking it as sent stops
    // the reminder job writing to the visitor again an hour later.
    const existing = await AppointmentModel.findById(id, { startAt: 1 }, { session }).lean();
    const soon = existing ? existing.startAt.getTime() - now.getTime() <= DAY_MS : false;

    const updated = await AppointmentModel.findOneAndUpdate(
      { _id: id, status: 'pending' },
      {
        $set: { status: 'confirmed', ...(soon ? { reminderSentAt: now } : {}) },
        $push: { manageTokenHashes: hashToken(token) },
      },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) return refuse(id, session);

    const details = mailDetails(updated, await branchOf(updated));
    await enqueueEmail(
      appointmentConfirmedEmail({
        to: [updated.visitor.email],
        name: updated.visitor.name,
        details,
        manageLink: manageLink(token),
      }),
      session,
    );
    await tellStudent(
      updated,
      {
        event: 'appointment.confirmed',
        title: 'Appointment confirmed',
        body: `Your meeting on ${details.when} at ${details.branchName} is confirmed.`,
      },
      session,
    );
    announceChange(updated, session);
    afterCommit(session, pushAdminCounts);
    await recordAudit(
      {
        actorId: actor.id,
        action: 'appointment.confirmed',
        entity: 'appointment',
        entityId: id,
        summary: `Confirmed the appointment with ${updated.visitor.name} on ${formatIstDateTime(updated.startAt)}.`,
        ip: actor.ip,
      },
      session,
    );
    return updated;
  });
  return presentOne(confirmed, now);
}

// pending or confirmed → cancelled, with a reason the visitor reads.
export async function cancelAppointmentAsAdmin(
  id: string,
  input: AdminCancelInput,
  actor: Actor,
  now: Date = new Date(),
): Promise<AdminAppointment> {
  const cancelled = await withTransaction(async (session) => {
    const updated = await AppointmentModel.findOneAndUpdate(
      { _id: id, isActive: true },
      {
        $set: {
          status: 'cancelled',
          isActive: false,
          cancelReason: input.reason,
          cancelledBy: 'admin',
        },
      },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) return refuse(id, session);

    const details = mailDetails(updated, await branchOf(updated));
    await enqueueEmail(
      appointmentCancelledEmail({
        to: [updated.visitor.email],
        name: updated.visitor.name,
        details,
        cancelledBy: 'admin',
        reason: input.reason,
        bookLink: bookLink(),
      }),
      session,
    );
    await tellStudent(
      updated,
      {
        event: 'appointment.cancelled',
        title: 'Appointment cancelled',
        body: `Your meeting on ${details.when} at ${details.branchName} was cancelled: ${input.reason}`,
      },
      session,
    );
    announceChange(updated, session);
    afterCommit(session, pushAdminCounts);
    await recordAudit(
      {
        actorId: actor.id,
        action: 'appointment.cancelled',
        entity: 'appointment',
        entityId: id,
        summary: `Cancelled the appointment with ${updated.visitor.name} on ${formatIstDateTime(updated.startAt)}.`,
        ip: actor.ip,
      },
      session,
    );
    return updated;
  });
  return presentOne(cancelled, now);
}

// confirmed → completed or no_show, once the meeting time has come.
async function closeAppointment(
  id: string,
  status: 'completed' | 'no_show',
  actor: Actor,
  now: Date,
): Promise<AdminAppointment> {
  const closed = await withTransaction(async (session) => {
    const updated = await AppointmentModel.findOneAndUpdate(
      { _id: id, status: 'confirmed', startAt: { $lte: now } },
      { $set: { status, isActive: false } },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) return refuse(id, session, true);
    announceChange(updated, session);

    await recordAudit(
      {
        actorId: actor.id,
        action: status === 'completed' ? 'appointment.completed' : 'appointment.no_show',
        entity: 'appointment',
        entityId: id,
        summary:
          status === 'completed'
            ? `Marked the appointment with ${updated.visitor.name} as completed.`
            : `Marked that ${updated.visitor.name} did not attend their appointment.`,
        ip: actor.ip,
      },
      session,
    );
    return updated;
  });
  return presentOne(closed, now);
}

export function completeAppointment(
  id: string,
  actor: Actor,
  now: Date = new Date(),
): Promise<AdminAppointment> {
  return closeAppointment(id, 'completed', actor, now);
}

export function markAppointmentNoShow(
  id: string,
  actor: Actor,
  now: Date = new Date(),
): Promise<AdminAppointment> {
  return closeAppointment(id, 'no_show', actor, now);
}

export async function updateAppointmentNote(
  id: string,
  input: AppointmentNoteInput,
  actor: Actor,
  now: Date = new Date(),
): Promise<AdminAppointment> {
  const saved = await withTransaction(async (session) => {
    const updated = await AppointmentModel.findByIdAndUpdate(
      id,
      { $set: { adminNote: input.adminNote } },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) throw notFound();
    await recordAudit(
      {
        actorId: actor.id,
        action: 'appointment.note_updated',
        entity: 'appointment',
        entityId: id,
        summary: `Edited the note on the appointment with ${updated.visitor.name}.`,
        ip: actor.ip,
      },
      session,
    );
    return updated;
  });
  return presentOne(saved, now);
}

// ---------- Reminders ----------

// Queues a reminder email for each confirmed meeting that starts within the next
// 24 hours and has not had one. Called by the scheduler every few minutes; it is safe
// to call as often as you like, because each booking is claimed in one atomic step.
export async function sendDueReminders(now: Date = new Date()): Promise<number> {
  let sent = 0;
  // A ceiling, so a surprise in the data can never make this loop for ever.
  for (let round = 0; round < 500; round += 1) {
    const reminded = await withTransaction(async (session) => {
      const token = randomToken();
      const due = await AppointmentModel.findOneAndUpdate(
        {
          status: 'confirmed',
          reminderSentAt: null,
          startAt: { $gt: now, $lte: new Date(now.getTime() + DAY_MS) },
        },
        { $set: { reminderSentAt: now }, $push: { manageTokenHashes: hashToken(token) } },
        { sort: { startAt: 1 }, returnDocument: 'after', session },
      ).lean();
      if (!due) return false;

      await enqueueEmail(
        appointmentReminderEmail({
          to: [due.visitor.email],
          name: due.visitor.name,
          details: mailDetails(due, await branchOf(due)),
          manageLink: manageLink(token),
        }),
        session,
      );
      return true;
    });
    if (!reminded) break;
    sent += 1;
  }
  return sent;
}
