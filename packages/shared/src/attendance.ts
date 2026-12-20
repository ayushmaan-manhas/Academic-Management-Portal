import { z } from 'zod';
import { istDateSchema } from './appointments.js';
import { emptyAsUndefined, objectIdSchema } from './common.js';
import { paginationQuerySchema } from './pagination.js';
import { studentPhotoSchema } from './students.js';

// Attendance.
//
// One record says how one student did in one course on one day. A student in two
// courses has two records for a day they had both classes. Days are calendar days in
// India, kept as text: "2026-12-08".

export const ATTENDANCE_STATUSES = ['present', 'absent', 'late', 'excused'] as const;
export const attendanceStatusSchema = z.enum(ATTENDANCE_STATUSES, 'Choose a status.');
export type AttendanceStatus = z.infer<typeof attendanceStatusSchema>;

export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  present: 'Present',
  absent: 'Absent',
  late: 'Late',
  excused: 'Excused',
};

// The key that sets each status on the marking screen, and the letter shown in a
// calendar square.
export const ATTENDANCE_STATUS_KEYS: Record<AttendanceStatus, string> = {
  present: 'P',
  absent: 'A',
  late: 'L',
  excused: 'E',
};

// How many records of each status.
export const attendanceCountsSchema = z.object({
  present: z.number(),
  absent: z.number(),
  late: z.number(),
  excused: z.number(),
});
export type AttendanceCounts = z.infer<typeof attendanceCountsSchema>;

export const emptyAttendanceCounts = (): AttendanceCounts => ({
  present: 0,
  absent: 0,
  late: 0,
  excused: 0,
});

export const attendanceMarked = (counts: AttendanceCounts): number =>
  counts.present + counts.absent + counts.late + counts.excused;

// Attendance % = (present + late) ÷ (all marked days − excused), to one decimal.
// A late student did come, so late counts as attended. An excused day is left out of
// the sum altogether: it neither helps nor hurts. With nothing left to divide by (no
// days marked, or every one excused) there is no percentage, and the answer is null.
export function attendancePercent(counts: AttendanceCounts): number | null {
  const counted = attendanceMarked(counts) - counts.excused;
  if (counted <= 0) return null;
  return Math.round(((counts.present + counts.late) / counted) * 1000) / 10;
}

// One status for a day with several classes, for the calendar: absent from any class
// shows as absent, then late, then present; excused only when every class was excused.
export function dayStatusOf(statuses: ReadonlyArray<AttendanceStatus>): AttendanceStatus | null {
  if (statuses.length === 0) return null;
  if (statuses.includes('absent')) return 'absent';
  if (statuses.includes('late')) return 'late';
  if (statuses.includes('present')) return 'present';
  return 'excused';
}

export const attendanceFiguresSchema = z.object({
  counts: attendanceCountsSchema,
  // Null when there is nothing to work a percentage out from.
  percent: z.number().nullable(),
});
export type AttendanceFigures = z.infer<typeof attendanceFiguresSchema>;

// ---------- Marking ----------

// GET /admin/attendance/roster?branchId=&courseId=&date=
export const attendanceRosterQuerySchema = z.object({
  branchId: objectIdSchema,
  courseId: objectIdSchema,
  date: istDateSchema,
});
export type AttendanceRosterQuery = z.infer<typeof attendanceRosterQuerySchema>;

export const rosterStudentSchema = z.object({
  studentId: z.string(),
  name: z.string(),
  admissionNo: z.string().nullable(),
  photo: studentPhotoSchema.nullable(),
  // What is saved for this day, or null when the student has not been marked yet.
  status: attendanceStatusSchema.nullable(),
  // False for a student who has left the course since: they are listed only because
  // they were marked on this day.
  enrolled: z.boolean(),
});
export type RosterStudent = z.infer<typeof rosterStudentSchema>;

export const attendanceRosterSchema = z.object({
  branchId: z.string(),
  branchName: z.string(),
  courseId: z.string(),
  courseName: z.string(),
  date: z.string(),
  // When this day was last saved, or null when it never was.
  markedAt: z.string().nullable(),
  students: z.array(rosterStudentSchema),
});
export type AttendanceRoster = z.infer<typeof attendanceRosterSchema>;

export const MAX_ROSTER_SIZE = 500;

// PUT /admin/attendance: the whole roster of one course at one branch on one day.
export const attendanceSaveSchema = z
  .object({
    branchId: objectIdSchema,
    courseId: objectIdSchema,
    date: istDateSchema,
    marks: z
      .array(z.object({ studentId: objectIdSchema, status: attendanceStatusSchema }))
      .min(1, 'There is nobody to mark.')
      .max(MAX_ROSTER_SIZE, `Mark at most ${MAX_ROSTER_SIZE} students at a time.`),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>();
    value.marks.forEach((mark, index) => {
      if (seen.has(mark.studentId)) {
        ctx.addIssue({
          code: 'custom',
          path: ['marks', index, 'studentId'],
          message: 'This student is in the list twice.',
        });
      }
      seen.add(mark.studentId);
    });
  });
export type AttendanceSaveInput = z.infer<typeof attendanceSaveSchema>;

export const attendanceSaveResultSchema = z.object({
  roster: attendanceRosterSchema,
  // How many marks were new or different from what was saved before.
  changed: z.number(),
  // How many "marked absent" emails were queued for families.
  absentEmails: z.number(),
});
export type AttendanceSaveResult = z.infer<typeof attendanceSaveResultSchema>;

// ---------- Reports ----------

export const ATTENDANCE_REPORT_MAX_DAYS = 366;

export const ATTENDANCE_GROUPS = ['student', 'course'] as const;
export const attendanceGroupSchema = z.enum(ATTENDANCE_GROUPS);
export type AttendanceGroup = z.infer<typeof attendanceGroupSchema>;

export const ATTENDANCE_SORTS = ['name', 'lowest'] as const;
export type AttendanceSort = (typeof ATTENDANCE_SORTS)[number];

const reportFilters = {
  // One row for each student, or one for each course.
  groupBy: attendanceGroupSchema.default('student'),
  branchId: emptyAsUndefined(objectIdSchema),
  courseId: emptyAsUndefined(objectIdSchema),
  studentId: emptyAsUndefined(objectIdSchema),
  // With no dates the report covers the last 30 days.
  from: emptyAsUndefined(istDateSchema),
  to: emptyAsUndefined(istDateSchema),
  // By name, or the lowest attendance first.
  sort: z.enum(ATTENDANCE_SORTS).default('name'),
};

// GET /admin/attendance/summary and GET /admin/attendance/report.csv
export const attendanceReportFiltersSchema = z.object(reportFilters);
export type AttendanceReportFilters = z.infer<typeof attendanceReportFiltersSchema>;

// GET /admin/attendance/report
export const attendanceReportQuerySchema = paginationQuerySchema.extend(reportFilters);
export type AttendanceReportQuery = z.infer<typeof attendanceReportQuerySchema>;

export const attendanceReportRowSchema = attendanceFiguresSchema.extend({
  // The student record's id or the course's id, by what the report is grouped on.
  id: z.string(),
  name: z.string(),
  // For a student.
  admissionNo: z.string().nullable(),
  branchName: z.string().nullable(),
  // For a course: how many students were marked in it.
  students: z.number().nullable(),
});
export type AttendanceReportRow = z.infer<typeof attendanceReportRowSchema>;

export const attendanceSummarySchema = attendanceFiguresSchema.extend({
  from: z.string(),
  to: z.string(),
  // How many different days have any attendance in them.
  days: z.number(),
});
export type AttendanceSummary = z.infer<typeof attendanceSummarySchema>;

// ---------- One student's attendance ----------

// GET /me/attendance?from=&to= and GET /admin/students/:id/attendance?from=&to=
// With no dates it covers this month and the five before it.
export const attendanceOverviewQuerySchema = z.object({
  from: emptyAsUndefined(istDateSchema),
  to: emptyAsUndefined(istDateSchema),
});
export type AttendanceOverviewQuery = z.infer<typeof attendanceOverviewQuerySchema>;

export const attendanceDaySchema = z.object({
  date: z.string(),
  // One status for the whole day (see dayStatusOf).
  status: attendanceStatusSchema,
  marks: z.array(
    z.object({ courseId: z.string(), courseName: z.string(), status: attendanceStatusSchema }),
  ),
});
export type AttendanceDay = z.infer<typeof attendanceDaySchema>;

export const attendanceOverviewSchema = z.object({
  from: z.string(),
  to: z.string(),
  // Always the 30 days up to today, whatever range was asked for.
  last30: attendanceFiguresSchema,
  range: attendanceFiguresSchema,
  // Every month in the range, oldest first, including months with nothing marked.
  months: z.array(attendanceFiguresSchema.extend({ month: z.string() })),
  courses: z.array(
    attendanceFiguresSchema.extend({ courseId: z.string(), courseName: z.string() }),
  ),
  // The days that have a mark, oldest first.
  days: z.array(attendanceDaySchema),
});
export type AttendanceOverview = z.infer<typeof attendanceOverviewSchema>;

// ---------- Settings ----------

// GET and PUT /admin/settings/attendance
export const attendanceSettingsSchema = z.object({
  // Email the family when a student is marked absent. Off unless the teacher turns it on.
  emailParentOnAbsent: z.boolean(),
});
export type AttendanceSettings = z.infer<typeof attendanceSettingsSchema>;

export const DEFAULT_ATTENDANCE_SETTINGS: AttendanceSettings = { emailParentOnAbsent: false };
