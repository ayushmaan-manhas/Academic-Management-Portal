import { z } from 'zod';
import { appointmentSchema } from './appointments.js';
import { attendanceFiguresSchema, type AttendanceStatus } from './attendance.js';
import { auditLogEntrySchema } from './audit.js';
import { feeMonthSchema, myFeeSummarySchema } from './fees.js';
import { inboxItemSchema } from './notifications.js';

// The two dashboards. Each is one request that gathers figures the other screens
// already show, worked out by the same server functions as those screens, so a number
// on a dashboard always matches the list behind it.

// How many of the newest notifications and study material items a student sees.
export const DASHBOARD_LIST_SIZE = 5;
// How many months the admin's fee chart covers, this month included.
export const DASHBOARD_FEE_MONTHS = 12;
// How many of the newest audit log entries the admin sees.
export const DASHBOARD_ACTIVITY_SIZE = 8;

// How many marked days in a row the student came to class, counting back from the
// newest marked day. A late arrival counts as coming. An excused day is skipped: it
// neither adds to the streak nor ends it. An absence ends it.
export function attendanceStreak(newestFirst: ReadonlyArray<AttendanceStatus>): number {
  let streak = 0;
  for (const status of newestFirst) {
    if (status === 'absent') break;
    if (status !== 'excused') streak += 1;
  }
  return streak;
}

// ---------- Student: GET /me/dashboard ----------

export const dashboardMaterialSchema = z.object({
  id: z.string(),
  courseId: z.string(),
  courseName: z.string(),
  title: z.string(),
  links: z.number(),
  photos: z.number(),
  createdAt: z.string(),
});
export type DashboardMaterial = z.infer<typeof dashboardMaterialSchema>;

export const studentDashboardSchema = z.object({
  // Null only if the branch was deleted.
  branch: z.object({ id: z.string(), name: z.string(), city: z.string() }).nullable(),
  fees: z.object({
    summary: myFeeSummarySchema,
    // The fee to pay first: the one whose due date comes soonest.
    next: z
      .object({
        id: z.string(),
        label: z.string(),
        // In paise.
        amount: z.number(),
        dueDate: z.string(),
        overdue: z.boolean(),
      })
      .nullable(),
  }),
  attendance: z.object({
    // The 30 days up to today.
    last30: attendanceFiguresSchema,
    // This month and the five before it, oldest first.
    months: z.array(attendanceFiguresSchema.extend({ month: z.string() })),
    streak: z.number(),
  }),
  unread: z.number(),
  notifications: z.array(inboxItemSchema),
  materials: z.array(dashboardMaterialSchema),
  // The soonest visit that is still on (waiting or confirmed).
  nextAppointment: appointmentSchema.nullable(),
});
export type StudentDashboard = z.infer<typeof studentDashboardSchema>;

// ---------- Admin: GET /admin/dashboard ----------

const countAndAmount = z.object({ count: z.number(), amount: z.number() });

export const adminDashboardSchema = z.object({
  // The day in India the figures are for: "2026-12-08".
  today: z.string(),
  queues: z.object({
    // Registrations waiting for an answer.
    registrations: z.number(),
    // Payments waiting to be verified.
    payments: z.number(),
    // New contact messages.
    messages: z.number(),
    // Fees still to pay whose due date has passed.
    overdue: countAndAmount,
    // Visits booked for today.
    appointmentsToday: z.object({
      // Every booking for today, whatever became of it: what the list for today holds.
      total: z.number(),
      // Still on: waiting for an answer, or confirmed.
      active: z.number(),
      toConfirm: z.number(),
      cancelled: z.number(),
    }),
  }),
  // Billed, collected and still open for each of the last months, oldest first.
  fees: z.array(feeMonthSchema),
  attendance: z.object({
    // The first of this month to today.
    from: z.string(),
    to: z.string(),
    overall: attendanceFiguresSchema,
    // Every active branch, by name; one with nothing marked has a null percentage.
    branches: z.array(
      attendanceFiguresSchema.extend({ branchId: z.string(), branchName: z.string() }),
    ),
  }),
  students: z.object({
    // Students with an active login.
    total: z.number(),
    branches: z.array(
      z.object({
        branchId: z.string(),
        branchName: z.string(),
        city: z.string(),
        students: z.number(),
      }),
    ),
  }),
  activity: z.array(auditLogEntrySchema),
});
export type AdminDashboard = z.infer<typeof adminDashboardSchema>;
