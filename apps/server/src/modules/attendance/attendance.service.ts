import { Types, type ClientSession, type PipelineStage } from 'mongoose';
import {
  ATTENDANCE_REPORT_MAX_DAYS,
  ATTENDANCE_STATUSES,
  attendanceMarked,
  attendancePercent,
  dayStatusOf,
  emptyAttendanceCounts,
  type AttendanceCounts,
  type AttendanceDay,
  type AttendanceFigures,
  type AttendanceOverview,
  type AttendanceOverviewQuery,
  type AttendanceReportFilters,
  type AttendanceReportQuery,
  type AttendanceReportRow,
  type AttendanceRoster,
  type AttendanceRosterQuery,
  type AttendanceSaveInput,
  type AttendanceSaveResult,
  type AttendanceStatus,
  type AttendanceSummary,
  type RosterStudent,
} from '@study-shack/shared';
import { getEnv } from '../../config/env.js';
import { enqueueEmail } from '../../jobs/queue.js';
import type { PageMeta } from '../../lib/api-response.js';
import { AppError } from '../../lib/app-error.js';
import { addDays, DAY_MS, formatIstDate, formatIstDateShort, istDateOf } from '../../lib/dates.js';
import { absentEmail } from '../../lib/mail/templates.js';
import { withTransaction } from '../../lib/with-transaction.js';
import { recordAudit } from '../audit/audit.service.js';
import { BranchModel } from '../branches/branch.model.js';
import type { Actor } from '../branches/branch.service.js';
import { CourseModel } from '../courses/course.model.js';
import { getAttendanceSettings } from '../settings/attendance-settings.service.js';
import { EnrollmentModel } from '../students/enrollment.model.js';
import { StudentModel } from '../students/student.model.js';
import { familyEmails, photoView, studentNotFound } from '../students/student.views.js';
import { UserModel } from '../users/user.model.js';
import { AttendanceModel, type Attendance } from './attendance.model.js';

// Attendance: marking a day, the admin's reports and a student's own view.

type StoredAttendance = Attendance & { _id: Types.ObjectId };

const todayInIndia = (): string => istDateOf(new Date());

// Sorts names as people expect: capitals do not matter, and "Class 9" comes before
// "Class 10".
const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

const invalid = (fields: Record<string, string[]>): AppError =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', fields);

const figuresOf = (counts: AttendanceCounts): AttendanceFigures => ({
  counts,
  percent: attendancePercent(counts),
});

function countsOf(statuses: Iterable<AttendanceStatus>): AttendanceCounts {
  const counts = emptyAttendanceCounts();
  for (const status of statuses) counts[status] += 1;
  return counts;
}

// "12 present, 1 absent, 0 late, 0 excused", for the audit log.
const countsInWords = (counts: AttendanceCounts): string =>
  ATTENDANCE_STATUSES.map((status) => `${counts[status]} ${status}`).join(', ');

// ---------- The roster for one day ----------

interface Place {
  branch: { _id: Types.ObjectId; name: string };
  course: { _id: Types.ObjectId; name: string };
}

async function placeOf(branchId: string, courseId: string): Promise<Place> {
  const [branch, course] = await Promise.all([
    BranchModel.findById(branchId, { name: 1 }).lean(),
    CourseModel.findById(courseId, { name: 1 }).lean(),
  ]);
  if (!branch) throw new AppError(404, 'BRANCH_NOT_FOUND', 'This branch was not found.');
  if (!course) throw new AppError(404, 'COURSE_NOT_FOUND', 'This course was not found.');
  return { branch, course };
}

interface DayKey {
  branchId: string;
  courseId: string;
  date: string;
}

// The students who were in the course at the branch on that day: their enrollment had
// started, and had not ended before it.
async function enrolledOn(key: DayKey, session?: ClientSession): Promise<Set<string>> {
  const enrollments = await EnrollmentModel.find(
    {
      branchId: key.branchId,
      courseId: key.courseId,
      startDate: { $lte: key.date },
      $or: [{ isActive: true }, { endDate: { $gte: key.date } }],
    },
    { studentId: 1 },
  )
    .session(session ?? null)
    .lean();
  return new Set(enrollments.map((enrollment) => String(enrollment.studentId)));
}

function recordsOn(key: DayKey, session?: ClientSession): Promise<StoredAttendance[]> {
  return AttendanceModel.find({ branchId: key.branchId, courseId: key.courseId, date: key.date })
    .session(session ?? null)
    .lean();
}

// Everyone to mark on a day, with what is saved for them so far. A student who has
// left the course since is still listed if they were marked that day, so the record
// can be seen and corrected.
export async function getRoster(query: AttendanceRosterQuery): Promise<AttendanceRoster> {
  const { branch, course } = await placeOf(query.branchId, query.courseId);
  const [enrolled, records] = await Promise.all([enrolledOn(query), recordsOn(query)]);
  const statusByStudent = new Map(
    records.map((record) => [String(record.studentId), record.status]),
  );
  const ids = [...new Set([...enrolled, ...statusByStudent.keys()])];

  const students = await StudentModel.find({ _id: { $in: ids } }).lean();
  const users = await UserModel.find(
    { _id: { $in: students.map((student) => student.userId) } },
    { name: 1 },
  ).lean();
  const nameByUser = new Map(users.map((user) => [String(user._id), user.name]));

  const rows: RosterStudent[] = students
    .map((student) => {
      const id = String(student._id);
      return {
        studentId: id,
        name: nameByUser.get(String(student.userId)) ?? 'A deleted student',
        admissionNo: student.admissionNo ?? null,
        photo: photoView(student),
        status: statusByStudent.get(id) ?? null,
        enrolled: enrolled.has(id),
      };
    })
    .sort((a, b) => byName.compare(a.name, b.name) || a.studentId.localeCompare(b.studentId));

  const lastSaved = records.reduce<Date | null>(
    (latest, record) => (!latest || record.updatedAt > latest ? record.updatedAt : latest),
    null,
  );
  return {
    branchId: String(branch._id),
    branchName: branch.name,
    courseId: String(course._id),
    courseName: course.name,
    date: query.date,
    markedAt: lastSaved ? lastSaved.toISOString() : null,
    students: rows,
  };
}

// ---------- Saving a day ----------

// A "marked absent" email goes out only for today or yesterday. Filling in an old week
// in one sitting should not send a family a string of emails about days long past.
const ABSENT_EMAIL_DAYS_BACK = 1;

async function queueAbsentEmails(
  studentIds: string[],
  place: Place,
  date: string,
  session: ClientSession,
): Promise<number> {
  if (studentIds.length === 0) return 0;
  const students = await StudentModel.find({ _id: { $in: studentIds } }, { userId: 1, parent: 1 })
    .session(session)
    .lean();
  const users = await UserModel.find(
    { _id: { $in: students.map((student) => student.userId) } },
    { name: 1, email: 1 },
  )
    .session(session)
    .lean();
  const userById = new Map(users.map((user) => [String(user._id), user]));
  const link = `${getEnv().WEB_ORIGIN}/student/attendance`;

  let queued = 0;
  for (const student of students) {
    const user = userById.get(String(student.userId));
    if (!user) continue;
    const to = familyEmails(user, student);
    if (to.length === 0) continue;
    await enqueueEmail(
      absentEmail({
        to,
        studentName: user.name,
        courseName: place.course.name,
        date: formatIstDate(date),
        link,
      }),
      session,
    );
    queued += 1;
  }
  return queued;
}

// Saves the marks for one course at one branch on one day. Saving the same day again
// changes the records that are there: only marks that are new or different are written,
// and only those can send an email.
export async function saveAttendance(
  input: AttendanceSaveInput,
  actor: Actor,
): Promise<AttendanceSaveResult> {
  const today = todayInIndia();
  if (input.date > today) {
    throw invalid({ date: ['Attendance cannot be marked for a day that has not come yet.'] });
  }
  const place = await placeOf(input.branchId, input.courseId);
  const settings = await getAttendanceSettings();
  const sendEmails =
    settings.emailParentOnAbsent && input.date >= addDays(today, -ABSENT_EMAIL_DAYS_BACK);

  const result = await withTransaction(async (session) => {
    // One at a time: a transaction cannot run two operations at once.
    const enrolled = await enrolledOn(input, session);
    const existing = await recordsOn(input, session);
    const saved = new Map(existing.map((record) => [String(record.studentId), record.status]));

    const fields: Record<string, string[]> = {};
    input.marks.forEach((mark, index) => {
      if (!enrolled.has(mark.studentId) && !saved.has(mark.studentId)) {
        fields[`marks.${index}.studentId`] = [
          'This student was not in this course at this branch on that day.',
        ];
      }
    });
    if (Object.keys(fields).length > 0) throw invalid(fields);

    const changed = input.marks.filter((mark) => saved.get(mark.studentId) !== mark.status);
    if (changed.length === 0) return { changed: 0, absentEmails: 0 };

    // An "upsert" updates the record if it is there and inserts it if it is not, in one
    // step. The unique index on (course, student, day) is what it matches on.
    await AttendanceModel.bulkWrite(
      changed.map((mark) => ({
        updateOne: {
          filter: {
            courseId: place.course._id,
            studentId: new Types.ObjectId(mark.studentId),
            date: input.date,
          },
          update: {
            $set: {
              status: mark.status,
              branchId: place.branch._id,
              markedBy: new Types.ObjectId(actor.id),
            },
          },
          upsert: true,
        },
      })),
      { session },
    );

    for (const mark of changed) saved.set(mark.studentId, mark.status);
    await recordAudit(
      {
        actorId: actor.id,
        action: existing.length === 0 ? 'attendance.marked' : 'attendance.updated',
        entity: 'attendance',
        entityId: String(place.course._id),
        summary: `${existing.length === 0 ? 'Marked' : 'Changed'} the attendance of ${place.course.name} at ${place.branch.name} for ${formatIstDateShort(input.date)}: ${countsInWords(countsOf(saved.values()))}.`,
        meta: { branchId: input.branchId, courseId: input.courseId, date: input.date },
        ip: actor.ip,
      },
      session,
    );

    const absentEmails = sendEmails
      ? await queueAbsentEmails(
          changed.filter((mark) => mark.status === 'absent').map((mark) => mark.studentId),
          place,
          input.date,
          session,
        )
      : 0;
    return { changed: changed.length, absentEmails };
  });

  return { roster: await getRoster(input), ...result };
}

// Takes a whole day's marks away again, for a day that was marked by mistake (the wrong
// date, or a holiday). Without this the mistake would stay in every percentage.
export async function clearAttendance(
  query: AttendanceRosterQuery,
  actor: Actor,
): Promise<AttendanceRoster> {
  const place = await placeOf(query.branchId, query.courseId);
  await withTransaction(async (session) => {
    const removed = await AttendanceModel.deleteMany(
      { branchId: query.branchId, courseId: query.courseId, date: query.date },
      { session },
    );
    if (removed.deletedCount === 0) return;
    await recordAudit(
      {
        actorId: actor.id,
        action: 'attendance.cleared',
        entity: 'attendance',
        entityId: String(place.course._id),
        summary: `Cleared the attendance of ${place.course.name} at ${place.branch.name} for ${formatIstDateShort(query.date)} (${removed.deletedCount} ${removed.deletedCount === 1 ? 'student' : 'students'}).`,
        meta: { branchId: query.branchId, courseId: query.courseId, date: query.date },
        ip: actor.ip,
      },
      session,
    );
  });
  return getRoster(query);
}

// ---------- Date ranges ----------

interface Range {
  from: string;
  to: string;
}

const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);

// The range that was asked for, or the usual one. `to` is today unless given, and
// `usualFrom` says where the range starts when no start was given.
function rangeOf(
  query: { from?: string | undefined; to?: string | undefined },
  usualFrom: (to: string) => string,
): Range {
  const to = query.to ?? todayInIndia();
  const from = query.from ?? usualFrom(to);
  if (from > to) throw invalid({ to: ['The end date cannot be before the start date.'] });
  if (daysBetween(from, to) >= ATTENDANCE_REPORT_MAX_DAYS) {
    throw invalid({ from: ['Choose a range of at most one year.'] });
  }
  return { from, to };
}

const last30Days = (to: string): string => addDays(to, -29);

// "2026-12" moved by some months: -5 gives "2026-07".
function shiftMonth(month: string, by: number): string {
  const [year = 0, monthNumber = 1] = month.split('-').map(Number);
  const moved = new Date(Date.UTC(year, monthNumber - 1 + by, 1));
  return moved.toISOString().slice(0, 7);
}

// This month and the five before it, from the 1st.
const sixMonths = (to: string): string => `${shiftMonth(to.slice(0, 7), -5)}-01`;

// ---------- Reports ----------

// An aggregation does not turn text into ids by itself, as find() does.
const idOf = (id: string): Types.ObjectId => new Types.ObjectId(id);

function reportMatch(filters: AttendanceReportFilters, range: Range): PipelineStage.Match {
  return {
    $match: {
      date: { $gte: range.from, $lte: range.to },
      ...(filters.branchId ? { branchId: idOf(filters.branchId) } : {}),
      ...(filters.courseId ? { courseId: idOf(filters.courseId) } : {}),
      ...(filters.studentId ? { studentId: idOf(filters.studentId) } : {}),
    },
  };
}

// Adds up how many records have each status, inside a $group stage.
const countEach = Object.fromEntries(
  ATTENDANCE_STATUSES.map((status) => [
    status,
    { $sum: { $cond: [{ $eq: ['$status', status] }, 1, 0] } },
  ]),
);

interface GroupedRow extends AttendanceCounts {
  _id: Types.ObjectId;
  students?: Types.ObjectId[];
}

const pickCounts = (row: AttendanceCounts): AttendanceCounts => ({
  present: row.present,
  absent: row.absent,
  late: row.late,
  excused: row.excused,
});

// Every row of the report, in order. An academy has some hundreds of students, so the
// whole list is built at once and the page is cut from it afterwards; the CSV file is
// the same list, uncut.
async function allReportRows(
  filters: AttendanceReportFilters,
  range: Range,
): Promise<AttendanceReportRow[]> {
  const byStudent = filters.groupBy === 'student';
  const grouped = await AttendanceModel.aggregate<GroupedRow>([
    reportMatch(filters, range),
    {
      $group: {
        _id: byStudent ? '$studentId' : '$courseId',
        ...countEach,
        ...(byStudent ? {} : { students: { $addToSet: '$studentId' } }),
      },
    },
  ]);
  const ids = grouped.map((row) => row._id);

  let rows: AttendanceReportRow[];
  if (byStudent) {
    const students = await StudentModel.find(
      { _id: { $in: ids } },
      { userId: 1, branchId: 1, admissionNo: 1 },
    ).lean();
    const [users, branches] = await Promise.all([
      UserModel.find(
        { _id: { $in: students.map((student) => student.userId) } },
        { name: 1 },
      ).lean(),
      BranchModel.find(
        { _id: { $in: students.map((student) => student.branchId) } },
        { name: 1 },
      ).lean(),
    ]);
    const studentById = new Map(students.map((student) => [String(student._id), student]));
    const nameByUser = new Map(users.map((user) => [String(user._id), user.name]));
    const nameByBranch = new Map(branches.map((branch) => [String(branch._id), branch.name]));
    rows = grouped.map((row) => {
      const student = studentById.get(String(row._id));
      return {
        id: String(row._id),
        name: (student && nameByUser.get(String(student.userId))) ?? 'A deleted student',
        admissionNo: student?.admissionNo ?? null,
        branchName: (student && nameByBranch.get(String(student.branchId))) ?? null,
        students: null,
        ...figuresOf(pickCounts(row)),
      };
    });
  } else {
    const courses = await CourseModel.find({ _id: { $in: ids } }, { name: 1 }).lean();
    const nameByCourse = new Map(courses.map((course) => [String(course._id), course.name]));
    rows = grouped.map((row) => ({
      id: String(row._id),
      name: nameByCourse.get(String(row._id)) ?? 'A deleted course',
      admissionNo: null,
      branchName: null,
      students: row.students?.length ?? 0,
      ...figuresOf(pickCounts(row)),
    }));
  }

  const inNameOrder = (a: AttendanceReportRow, b: AttendanceReportRow): number =>
    byName.compare(a.name, b.name) || a.id.localeCompare(b.id);
  // Rows with no percentage (every day excused) go last when the lowest come first.
  const rate = (row: AttendanceReportRow): number => row.percent ?? Number.POSITIVE_INFINITY;
  return rows.sort(
    filters.sort === 'lowest' ? (a, b) => rate(a) - rate(b) || inNameOrder(a, b) : inNameOrder,
  );
}

export async function attendanceReport(
  query: AttendanceReportQuery,
): Promise<{ items: AttendanceReportRow[]; meta: PageMeta }> {
  const rows = await allReportRows(query, rangeOf(query, last30Days));
  const start = (query.page - 1) * query.limit;
  return {
    items: rows.slice(start, start + query.limit),
    meta: { page: query.page, limit: query.limit, total: rows.length },
  };
}

// The figures for everything the filters let through, whichever page is showing.
export async function attendanceSummary(
  filters: AttendanceReportFilters,
): Promise<AttendanceSummary> {
  const range = rangeOf(filters, last30Days);
  const [row] = await AttendanceModel.aggregate<AttendanceCounts & { days: string[] }>([
    reportMatch(filters, range),
    { $group: { _id: null, ...countEach, days: { $addToSet: '$date' } } },
  ]);
  return {
    ...range,
    ...figuresOf(row ? pickCounts(row) : emptyAttendanceCounts()),
    days: row?.days.length ?? 0,
  };
}

// The figures of each branch over a range of days, for the admin's dashboard. A branch
// with nothing marked is not in the map. Each entry equals what `attendanceSummary`
// gives for that branch and the same days.
export async function attendanceByBranch(range: {
  from: string;
  to: string;
}): Promise<Map<string, AttendanceFigures>> {
  const rows = await AttendanceModel.aggregate<GroupedRow>([
    { $match: { date: { $gte: range.from, $lte: range.to } } },
    { $group: { _id: '$branchId', ...countEach } },
  ]);
  return new Map(rows.map((row) => [String(row._id), figuresOf(pickCounts(row))]));
}

// An invisible first character (the "byte order mark") that tells Excel the file is
// UTF-8, so names keep their letters.
const UTF8_MARK = String.fromCharCode(0xfeff);

// A spreadsheet reads a cell that starts with =, +, - or @ as a formula. Names are typed
// by families on the registration form, so such a cell gets a leading apostrophe, which
// makes it plain text. Cells with a comma, a quote or a line break are quoted.
function csvCell(value: string | number | null): string {
  if (value === null) return '';
  if (typeof value === 'number') return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export async function attendanceReportCsv(
  filters: AttendanceReportFilters,
): Promise<{ fileName: string; data: string }> {
  const range = rangeOf(filters, last30Days);
  const rows = await allReportRows(filters, range);
  const byStudent = filters.groupBy === 'student';
  const numbers = ['Present', 'Absent', 'Late', 'Excused', 'Days marked', 'Attendance %'];
  const header = byStudent
    ? ['Student', 'Admission no.', 'Branch', ...numbers]
    : ['Course', 'Students', ...numbers];
  const lines = rows.map((row) => [
    row.name,
    ...(byStudent ? [row.admissionNo, row.branchName] : [row.students]),
    row.counts.present,
    row.counts.absent,
    row.counts.late,
    row.counts.excused,
    attendanceMarked(row.counts),
    row.percent,
  ]);
  const text = [header, ...lines].map((cells) => cells.map(csvCell).join(',')).join('\r\n');
  return {
    fileName: `attendance-by-${filters.groupBy}-${range.from}-to-${range.to}.csv`,
    data: `${UTF8_MARK}${text}\r\n`,
  };
}

// ---------- One student's attendance ----------

function monthsIn(range: Range): string[] {
  const months: string[] = [];
  for (let month = range.from.slice(0, 7); month <= range.to.slice(0, 7);) {
    months.push(month);
    month = shiftMonth(month, 1);
  }
  return months;
}

async function overviewOf(
  studentId: Types.ObjectId,
  query: AttendanceOverviewQuery,
): Promise<AttendanceOverview> {
  const range = rangeOf(query, sixMonths);
  const today = todayInIndia();
  const [records, recent] = await Promise.all([
    AttendanceModel.find(
      { studentId, date: { $gte: range.from, $lte: range.to } },
      { courseId: 1, date: 1, status: 1 },
    )
      .sort({ date: 1 })
      .lean(),
    AttendanceModel.find(
      { studentId, date: { $gte: last30Days(today), $lte: today } },
      { status: 1 },
    ).lean(),
  ]);
  const courses = await CourseModel.find(
    { _id: { $in: [...new Set(records.map((record) => String(record.courseId)))] } },
    { name: 1 },
  ).lean();
  const nameByCourse = new Map(courses.map((course) => [String(course._id), course.name]));
  const courseName = (id: string): string => nameByCourse.get(id) ?? 'A deleted course';

  const byMonth = new Map(monthsIn(range).map((month) => [month, emptyAttendanceCounts()]));
  const byCourse = new Map<string, AttendanceCounts>();
  const byDay = new Map<string, AttendanceDay['marks']>();
  for (const record of records) {
    const courseId = String(record.courseId);
    const month = byMonth.get(record.date.slice(0, 7));
    if (month) month[record.status] += 1;
    const course = byCourse.get(courseId) ?? emptyAttendanceCounts();
    course[record.status] += 1;
    byCourse.set(courseId, course);
    const marks = byDay.get(record.date) ?? [];
    marks.push({ courseId, courseName: courseName(courseId), status: record.status });
    byDay.set(record.date, marks);
  }

  return {
    ...range,
    last30: figuresOf(countsOf(recent.map((record) => record.status))),
    range: figuresOf(countsOf(records.map((record) => record.status))),
    months: [...byMonth].map(([month, counts]) => ({ month, ...figuresOf(counts) })),
    courses: [...byCourse]
      .map(([courseId, counts]) => ({
        courseId,
        courseName: courseName(courseId),
        ...figuresOf(counts),
      }))
      .sort((a, b) => byName.compare(a.courseName, b.courseName)),
    days: [...byDay].map(([date, marks]) => ({
      date,
      // The map only holds days that have at least one mark.
      status: dayStatusOf(marks.map((mark) => mark.status)) ?? 'present',
      marks: marks.sort((a, b) => byName.compare(a.courseName, b.courseName)),
    })),
  };
}

// The signed-in student's own attendance. The student is found from the login, never
// from an id in the request.
export async function myAttendance(
  userId: string,
  query: AttendanceOverviewQuery,
): Promise<AttendanceOverview> {
  const student = await StudentModel.findOne({ userId }, { _id: 1 }).lean();
  if (!student) throw studentNotFound();
  return overviewOf(student._id, query);
}

// The same view of any student, for the admin.
export async function studentAttendance(
  studentId: string,
  query: AttendanceOverviewQuery,
): Promise<AttendanceOverview> {
  const student = await StudentModel.findById(studentId, { _id: 1 }).lean();
  if (!student) throw studentNotFound();
  return overviewOf(student._id, query);
}
