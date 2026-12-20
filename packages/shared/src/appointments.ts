import { z } from 'zod';
import {
  emailSchema,
  emptyAsUndefined,
  objectIdSchema,
  optionalTextSchema,
  phoneSchema,
  textSchema,
} from './common.js';
import { paginationQuerySchema } from './pagination.js';

// Meetings with the teacher. One teacher runs every branch, so a time booked at one
// branch is taken at all of them.

export const APPOINTMENT_STATUSES = [
  'pending',
  'confirmed',
  'cancelled',
  'completed',
  'no_show',
] as const;
export const appointmentStatusSchema = z.enum(APPOINTMENT_STATUSES);
export type AppointmentStatus = z.infer<typeof appointmentStatusSchema>;

// A booking holds its slot while it is pending or confirmed.
export const ACTIVE_APPOINTMENT_STATUSES: ReadonlyArray<AppointmentStatus> = [
  'pending',
  'confirmed',
];

export const APPOINTMENT_STATUS_LABELS: Record<AppointmentStatus, string> = {
  pending: 'Waiting for confirmation',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  completed: 'Completed',
  no_show: 'Did not attend',
};

export const APPOINTMENT_RELATIONS = ['parent', 'student'] as const;
export const appointmentRelationSchema = z.enum(APPOINTMENT_RELATIONS);
export type AppointmentRelation = z.infer<typeof appointmentRelationSchema>;

export const APPOINTMENT_RELATION_LABELS: Record<AppointmentRelation, string> = {
  parent: 'Parent or guardian',
  student: 'Student',
};

export const APPOINTMENT_PURPOSES = ['admission', 'fees', 'progress', 'other'] as const;
export const appointmentPurposeSchema = z.enum(APPOINTMENT_PURPOSES);
export type AppointmentPurpose = z.infer<typeof appointmentPurposeSchema>;

export const APPOINTMENT_PURPOSE_LABELS: Record<AppointmentPurpose, string> = {
  admission: 'Admission enquiry',
  fees: 'Fees',
  progress: 'Progress discussion',
  other: 'Something else',
};

// ---------- Dates and times in India ----------

// A calendar day in India, e.g. "2026-12-07".
export const istDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-31.')
  .refine((value) => {
    const moment = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(moment.getTime()) && moment.toISOString().slice(0, 10) === value;
  }, 'This date does not exist.');

// A time of day on a 24-hour clock, e.g. "16:30".
export const timeOfDaySchema = z
  .string()
  .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 16:30.');

// "16:30" as minutes since midnight: 990.
export function minutesOfDay(time: string): number {
  const [hours = '0', minutes = '0'] = time.split(':');
  return Number(hours) * 60 + Number(minutes);
}

export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

// ---------- A branch's appointment hours ----------

export const MAX_WEEKLY_HOURS = 28;
export const MAX_BLOCKED_DATES = 60;

// One stretch of time in the week when the teacher takes meetings at a branch.
export const weeklyHoursSchema = z
  .object({
    // 0 is Sunday, as in JavaScript's Date and on our calendars.
    weekday: z.number().int().min(0).max(6),
    start: timeOfDaySchema,
    end: timeOfDaySchema,
  })
  .refine((entry) => minutesOfDay(entry.end) - minutesOfDay(entry.start) >= 15, {
    message: 'The end time must be at least 15 minutes after the start.',
    path: ['end'],
  });
export type WeeklyHours = z.infer<typeof weeklyHoursSchema>;

export const blockedDateSchema = z.object({
  date: istDateSchema,
  reason: optionalTextSchema(120),
});
export type BlockedDate = z.infer<typeof blockedDateSchema>;

// Do two stretches on the same weekday share any time? Touching ends do not count:
// 16:00–17:00 and 17:00–18:00 are fine.
export function hoursOverlap(first: WeeklyHours, second: WeeklyHours): boolean {
  return (
    first.weekday === second.weekday &&
    minutesOfDay(first.start) < minutesOfDay(second.end) &&
    minutesOfDay(second.start) < minutesOfDay(first.end)
  );
}

// PUT /admin/branches/:id/appointment-hours
export const appointmentHoursSchema = z
  .object({
    weekly: z
      .array(weeklyHoursSchema)
      .max(MAX_WEEKLY_HOURS, `Use at most ${MAX_WEEKLY_HOURS} rows.`),
    blockedDates: z
      .array(blockedDateSchema)
      .max(MAX_BLOCKED_DATES, `Use at most ${MAX_BLOCKED_DATES} dates.`),
  })
  .superRefine((hours, context) => {
    hours.weekly.forEach((entry, index) => {
      const clash = hours.weekly.findIndex(
        (other, otherIndex) => otherIndex < index && hoursOverlap(entry, other),
      );
      if (clash !== -1) {
        context.addIssue({
          code: 'custom',
          message: `These hours overlap another row on ${WEEKDAY_NAMES[entry.weekday] ?? 'the same day'}.`,
          path: ['weekly', index, 'start'],
        });
      }
    });
    hours.blockedDates.forEach((entry, index) => {
      if (hours.blockedDates.findIndex((other) => other.date === entry.date) < index) {
        context.addIssue({
          code: 'custom',
          message: 'This date is already in the list.',
          path: ['blockedDates', index, 'date'],
        });
      }
    });
  });
export type AppointmentHours = z.infer<typeof appointmentHoursSchema>;
export type AppointmentHoursFormValues = z.input<typeof appointmentHoursSchema>;

// ---------- Academy-wide slot settings ----------

export const SLOT_MINUTES_CHOICES = [15, 20, 30, 45, 60] as const;

export const DEFAULT_APPOINTMENT_SETTINGS = {
  slotMinutes: 30,
  bookingWindowDays: 30,
  minNoticeHours: 12,
} as const;

export const appointmentSettingsSchema = z.object({
  // How long one meeting lasts.
  slotMinutes: z
    .number()
    .int()
    .refine((value) => (SLOT_MINUTES_CHOICES as ReadonlyArray<number>).includes(value), {
      message: 'Choose one of the slot lengths.',
    }),
  // How far ahead a visitor may book.
  bookingWindowDays: z
    .number('Enter a number of days.')
    .int('Enter a whole number of days.')
    .min(1, 'Use at least 1 day.')
    .max(90, 'Use at most 90 days.'),
  // How much warning the teacher needs before a meeting.
  minNoticeHours: z
    .number('Enter a number of hours.')
    .int('Enter a whole number of hours.')
    .min(0, 'This cannot be negative.')
    .max(168, 'Use at most 168 hours (one week).'),
});
export type AppointmentSettings = z.infer<typeof appointmentSettingsSchema>;

// ---------- Free slots ----------

// GET /branches/:id/slots?from=&to=
export const slotsQuerySchema = z.object({
  from: emptyAsUndefined(istDateSchema),
  to: emptyAsUndefined(istDateSchema),
});
export type SlotsQuery = z.infer<typeof slotsQuerySchema>;

export const slotSchema = z.object({
  // Moments in time (UTC, ISO text). Show them in India's time.
  startAt: z.string(),
  endAt: z.string(),
});
export type Slot = z.infer<typeof slotSchema>;

export const slotDaySchema = z.object({
  date: z.string(),
  // Set when the admin blocked the whole day, e.g. "Diwali".
  blockedReason: z.string().nullable(),
  slots: z.array(slotSchema),
});
export type SlotDay = z.infer<typeof slotDaySchema>;

export const branchSlotsSchema = z.object({
  slotMinutes: z.number(),
  minNoticeHours: z.number(),
  // The first and last day a visitor may book, in India.
  from: z.string(),
  to: z.string(),
  days: z.array(slotDaySchema),
});
export type BranchSlots = z.infer<typeof branchSlotsSchema>;

// ---------- Booking ----------

export const appointmentVisitorSchema = z.object({
  name: textSchema('your name', 2, 80),
  relation: appointmentRelationSchema,
  phone: phoneSchema,
  email: emailSchema,
  // About the student the meeting is for. Both may be left empty.
  board: optionalTextSchema(40),
  classLevel: optionalTextSchema(20),
});

// POST /appointments and POST /me/appointments
export const appointmentBookingSchema = z.object({
  branchId: objectIdSchema,
  // The slot's start, exactly as GET /branches/:id/slots gave it.
  startAt: z.iso.datetime({ error: 'Choose a time.' }),
  visitor: appointmentVisitorSchema,
  purpose: appointmentPurposeSchema,
  message: optionalTextSchema(1000),
  // A "honeypot": a field people never see. See contactFormSchema.
  website: z.string().max(200).optional(),
});
export type AppointmentBookingInput = z.infer<typeof appointmentBookingSchema>;
export type AppointmentBookingFormValues = z.input<typeof appointmentBookingSchema>;

export const appointmentCancelledBySchema = z.enum(['visitor', 'admin']);

// A booking as the person who made it sees it.
export const appointmentSchema = z.object({
  id: z.string(),
  status: appointmentStatusSchema,
  startAt: z.string(),
  endAt: z.string(),
  // Null if the branch was deleted afterwards.
  branch: z
    .object({
      id: z.string(),
      slug: z.string(),
      name: z.string(),
      addressLine: z.string(),
      city: z.string(),
      phone: z.string(),
    })
    .nullable(),
  visitor: z.object({
    name: z.string(),
    relation: appointmentRelationSchema,
    phone: z.string(),
    email: z.string(),
    board: z.string(),
    classLevel: z.string(),
  }),
  purpose: appointmentPurposeSchema,
  message: z.string(),
  cancelReason: z.string().nullable(),
  cancelledBy: appointmentCancelledBySchema.nullable(),
  // True while the visitor may still cancel it: pending or confirmed, and not yet begun.
  canCancel: z.boolean(),
  createdAt: z.string(),
});
export type Appointment = z.infer<typeof appointmentSchema>;

// The answer to a booking. The manage link is also emailed.
export const appointmentBookedSchema = appointmentSchema.extend({
  manageToken: z.string(),
});
export type AppointmentBooked = z.infer<typeof appointmentBookedSchema>;

// A booking as the admin sees it.
export const adminAppointmentSchema = appointmentSchema.extend({
  // A private note. The visitor never sees it.
  adminNote: z.string(),
  // Set when a signed-in student made the booking.
  student: z.object({ id: z.string(), name: z.string(), username: z.string() }).nullable(),
  updatedAt: z.string(),
});
export type AdminAppointment = z.infer<typeof adminAppointmentSchema>;

// The link in the email: /appointments/manage/<token>
export const manageTokenParamsSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
});

// POST /appointments/manage/:token/cancel and POST /me/appointments/:id/cancel
export const visitorCancelSchema = z.object({
  reason: optionalTextSchema(300),
});
export type VisitorCancelInput = z.infer<typeof visitorCancelSchema>;

// ---------- Admin ----------

// GET /admin/appointments?branchId=&status=&from=&to=&order=&page=
export const adminAppointmentListQuerySchema = paginationQuerySchema.extend({
  branchId: emptyAsUndefined(objectIdSchema),
  status: emptyAsUndefined(appointmentStatusSchema),
  // Calendar days in India, both included.
  from: emptyAsUndefined(istDateSchema),
  to: emptyAsUndefined(istDateSchema),
  // asc lists the soonest first, desc the latest first.
  order: z.enum(['asc', 'desc']).default('asc'),
});
export type AdminAppointmentListQuery = z.infer<typeof adminAppointmentListQuerySchema>;

// GET /admin/appointments/calendar?from=&to=&branchId=
export const appointmentCalendarQuerySchema = z
  .object({
    from: istDateSchema,
    to: istDateSchema,
    branchId: emptyAsUndefined(objectIdSchema),
  })
  .refine((query) => query.from <= query.to, { message: 'The range is back to front.' });
export type AppointmentCalendarQuery = z.infer<typeof appointmentCalendarQuerySchema>;

// One day on the admin's calendar.
export const appointmentCalendarDaySchema = z.object({
  date: z.string(),
  pending: z.number(),
  confirmed: z.number(),
  // Completed, did not attend and cancelled together.
  closed: z.number(),
});
export type AppointmentCalendarDay = z.infer<typeof appointmentCalendarDaySchema>;

// POST /admin/appointments/:id/cancel
export const adminCancelSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Give a short reason. The visitor will read it.')
    .max(300, 'Use at most 300 characters.'),
});
export type AdminCancelInput = z.infer<typeof adminCancelSchema>;

// PATCH /admin/appointments/:id
export const appointmentNoteSchema = z.object({
  adminNote: z.string().trim().max(1000, 'Use at most 1,000 characters.'),
});
export type AppointmentNoteInput = z.infer<typeof appointmentNoteSchema>;

export const appointmentIdParamsSchema = z.object({ id: objectIdSchema });
