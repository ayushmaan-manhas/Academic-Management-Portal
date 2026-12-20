import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  attendancePercent,
  dayStatusOf,
  type AttendanceOverview,
  type AttendanceReportRow,
  type AttendanceRoster,
  type AttendanceSaveResult,
  type AttendanceSettings,
  type AttendanceStatus,
  type AttendanceSummary,
} from '@study-shack/shared';
import { createApp } from '../../app.js';
import { JobModel } from '../../jobs/job.model.js';
import { addDays, istDateOf } from '../../lib/dates.js';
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
import { BranchModel } from '../branches/branch.model.js';
import { CourseModel, type CourseDocument } from '../courses/course.model.js';
import { SettingsModel } from '../settings/settings.model.js';
import { EnrollmentModel } from '../students/enrollment.model.js';
import { StudentModel } from '../students/student.model.js';
import { UserModel } from '../users/user.model.js';
import { AttendanceModel } from './attendance.model.js';

let app: Express;
let branchId: string;
let admin: string;
let maths: CourseDocument;

const today = istDateOf(new Date());
const yesterday = addDays(today, -1);

beforeAll(async () => {
  await startTestDatabase();
  await Promise.all([UserModel.init(), StudentModel.init(), AttendanceModel.init()]);
  app = createApp();
});

afterAll(async () => {
  await stopTestDatabase();
});

beforeEach(async () => {
  await Promise.all([
    UserModel.deleteMany({}),
    StudentModel.deleteMany({}),
    EnrollmentModel.deleteMany({}),
    CourseModel.deleteMany({}),
    BranchModel.deleteMany({}),
    JobModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
    AttendanceModel.deleteMany({}),
    SettingsModel.deleteMany({}),
  ]);
  branchId = (await createBranch({ name: 'Sector 17' })).id;
  admin = await adminToken(app);
  maths = await createCourse('Mathematics');
});

// ---------- Helpers ----------

async function createCourse(subject: string, classLevel = '8'): Promise<CourseDocument> {
  const name = `CBSE-${classLevel}-${subject}`;
  return CourseModel.create({
    board: 'CBSE',
    classLevel,
    subject,
    name,
    nameKey: name.toLowerCase(),
    branchIds: [branchId],
  });
}

interface TestStudent {
  // The student record's id.
  id: string;
  username: string;
  token: () => Promise<string>;
}

let admissions = 0;

async function createStudent(
  name: string,
  options: {
    branchId?: string;
    email?: string | null;
    parentEmail?: string | null;
    // The courses the student is in. Mathematics unless told otherwise.
    courses?: CourseDocument[];
    startDate?: string;
    endDate?: string;
  } = {},
): Promise<TestStudent> {
  admissions += 1;
  const user = await createUser({ name, status: 'active', email: options.email ?? null });
  const student = await StudentModel.create({
    userId: user._id,
    branchId: options.branchId ?? branchId,
    admissionNo: `SS-2026-${String(admissions).padStart(4, '0')}`,
    board: 'CBSE',
    classLevel: '8',
    school: 'DAV Public School',
    dateOfBirth: '2012-08-21',
    subjects: 'Maths',
    address: {
      line1: '12 Model Town',
      area: 'Sector 17',
      city: 'Chandigarh',
      state: 'Chandigarh',
      pincode: '160017',
    },
    parent: {
      name: 'Anita Sharma',
      relation: 'mother',
      phone: '9876543210',
      email: options.parentEmail ?? null,
    },
  });
  for (const course of options.courses ?? [maths]) {
    await EnrollmentModel.create({
      studentId: student._id,
      courseId: course._id,
      branchId: student.branchId,
      monthlyFee: 150000,
      startDate: options.startDate ?? '2020-01-01',
      endDate: options.endDate ?? null,
      isActive: !options.endDate,
    });
  }
  return {
    id: student.id,
    username: user.username,
    token: async () => (await signIn(app, user.username)).accessToken,
  };
}

type Marks = Array<[TestStudent, AttendanceStatus]>;

function save(
  date: string,
  marks: Marks,
  course: CourseDocument = maths,
  branch: string = branchId,
) {
  return request(app)
    .put('/api/v1/admin/attendance')
    .set(bearer(admin))
    .send({
      branchId: branch,
      courseId: course.id,
      date,
      marks: marks.map(([student, status]) => ({ studentId: student.id, status })),
    });
}

async function mark(date: string, marks: Marks, course?: CourseDocument): Promise<void> {
  const res = await save(date, marks, course);
  expect(res.status).toBe(200);
}

async function roster(date: string, course: CourseDocument = maths): Promise<AttendanceRoster> {
  const res = await request(app)
    .get('/api/v1/admin/attendance/roster')
    .query({ branchId, courseId: course.id, date })
    .set(bearer(admin));
  expect(res.status).toBe(200);
  return (res.body as Envelope<AttendanceRoster>).data as AttendanceRoster;
}

async function overview(token: string, query: Record<string, string> = {}) {
  const res = await request(app).get('/api/v1/me/attendance').query(query).set(bearer(token));
  expect(res.status).toBe(200);
  return (res.body as Envelope<AttendanceOverview>).data as AttendanceOverview;
}

async function report(query: Record<string, string> = {}) {
  const res = await request(app)
    .get('/api/v1/admin/attendance/report')
    .query(query)
    .set(bearer(admin));
  expect(res.status).toBe(200);
  return res.body as Envelope<AttendanceReportRow[]>;
}

async function turnOnAbsentEmail(): Promise<void> {
  const res = await request(app)
    .put('/api/v1/admin/settings/attendance')
    .set(bearer(admin))
    .send({ emailParentOnAbsent: true });
  expect(res.status).toBe(200);
}

// ---------- The formula ----------

describe('attendance %', () => {
  it('is (present + late) ÷ (all marked − excused), to one decimal', () => {
    // 6 present + 2 late = 8 attended, out of 12 marked − 2 excused = 10.
    expect(attendancePercent({ present: 6, late: 2, absent: 2, excused: 2 })).toBe(80);
    expect(attendancePercent({ present: 2, late: 0, absent: 1, excused: 0 })).toBe(66.7);
    expect(attendancePercent({ present: 5, late: 0, absent: 0, excused: 3 })).toBe(100);
    expect(attendancePercent({ present: 0, late: 0, absent: 4, excused: 0 })).toBe(0);
  });

  it('has no value when nothing counts', () => {
    expect(attendancePercent({ present: 0, late: 0, absent: 0, excused: 0 })).toBeNull();
    expect(attendancePercent({ present: 0, late: 0, absent: 0, excused: 3 })).toBeNull();
  });

  it('gives a day with several classes one status', () => {
    expect(dayStatusOf(['present', 'absent'])).toBe('absent');
    expect(dayStatusOf(['present', 'late'])).toBe('late');
    expect(dayStatusOf(['present', 'excused'])).toBe('present');
    expect(dayStatusOf(['excused', 'excused'])).toBe('excused');
    expect(dayStatusOf([])).toBeNull();
  });
});

// ---------- The roster ----------

describe('the roster', () => {
  it('lists the students of that branch in the course on that day, by name', async () => {
    const other = (await createBranch({ name: 'Mohali' })).id;
    await createStudent('Zoya Khan');
    await createStudent('aarav Mehta');
    await createStudent('Elsewhere Student', { branchId: other });
    await createStudent('Science Only', { courses: [await createCourse('Science')] });
    await createStudent('Joined Later', { startDate: addDays(today, 5) });
    await createStudent('Left Already', { endDate: addDays(today, -10) });

    const data = await roster(today);
    expect(data).toMatchObject({
      branchName: 'Sector 17',
      courseName: 'CBSE-8-Mathematics',
      date: today,
      markedAt: null,
    });
    expect(data.students.map((student) => student.name)).toEqual(['aarav Mehta', 'Zoya Khan']);
    expect(data.students.every((student) => student.status === null && student.enrolled)).toBe(
      true,
    );
    expect(data.students[0]?.admissionNo).toMatch(/^SS-2026-\d{4}$/);

    // The student who has left is on the roster of a day they were still there.
    const before = await roster(addDays(today, -20));
    expect(before.students.map((student) => student.name)).toContain('Left Already');
  });

  it('keeps showing a marked student who has left the course since', async () => {
    const riya = await createStudent('Riya Sharma');
    await mark(yesterday, [[riya, 'late']]);
    await EnrollmentModel.updateMany(
      { studentId: riya.id },
      { $set: { isActive: false, endDate: addDays(today, -3) } },
    );

    const data = await roster(yesterday);
    expect(data.students).toHaveLength(1);
    expect(data.students[0]).toMatchObject({
      name: 'Riya Sharma',
      status: 'late',
      enrolled: false,
    });
  });

  it('answers 404 for a branch or course that does not exist', async () => {
    const res = await request(app)
      .get('/api/v1/admin/attendance/roster')
      .query({ branchId, courseId: 'a'.repeat(24), date: today })
      .set(bearer(admin));
    expect(res.status).toBe(404);
    expect((res.body as Envelope).error?.code).toBe('COURSE_NOT_FOUND');
  });
});

// ---------- Saving ----------

describe('saving a day', () => {
  it('saves a mark for each student and writes one audit entry', async () => {
    const riya = await createStudent('Riya Sharma');
    const kabir = await createStudent('Kabir Singh');
    const res = await save(today, [
      [riya, 'present'],
      [kabir, 'absent'],
    ]);
    expect(res.status).toBe(200);
    const result = (res.body as Envelope<AttendanceSaveResult>).data as AttendanceSaveResult;
    expect(result.changed).toBe(2);
    expect(result.absentEmails).toBe(0);
    expect(result.roster.markedAt).not.toBeNull();
    expect(result.roster.students.map((student) => [student.name, student.status])).toEqual([
      ['Kabir Singh', 'absent'],
      ['Riya Sharma', 'present'],
    ]);

    const logs = await AuditLogModel.find({ entity: 'attendance' }).lean();
    expect(logs).toHaveLength(1);
    expect(logs[0]?.action).toBe('attendance.marked');
    expect(logs[0]?.summary).toContain('CBSE-8-Mathematics at Sector 17');
    expect(logs[0]?.summary).toContain('1 present, 1 absent, 0 late, 0 excused');
  });

  it('updates the same records when the day is saved again', async () => {
    const riya = await createStudent('Riya Sharma');
    const kabir = await createStudent('Kabir Singh');
    await mark(today, [
      [riya, 'present'],
      [kabir, 'absent'],
    ]);
    const first = await AttendanceModel.find({}).sort({ studentId: 1 }).lean();

    const res = await save(today, [
      [riya, 'present'],
      [kabir, 'excused'],
    ]);
    expect(res.status).toBe(200);
    // Only Kabir's mark was different.
    expect((res.body as Envelope<AttendanceSaveResult>).data?.changed).toBe(1);

    const second = await AttendanceModel.find({}).sort({ studentId: 1 }).lean();
    expect(second).toHaveLength(2);
    expect(second.map((record) => String(record._id))).toEqual(
      first.map((record) => String(record._id)),
    );
    expect(second.find((record) => String(record.studentId) === kabir.id)?.status).toBe('excused');

    const actions = (await AuditLogModel.find({ entity: 'attendance' }).sort({ at: 1 }).lean()).map(
      (log) => log.action,
    );
    expect(actions).toEqual(['attendance.marked', 'attendance.updated']);

    // Saving with nothing different writes nothing, and no audit entry.
    const again = await save(today, [
      [riya, 'present'],
      [kabir, 'excused'],
    ]);
    expect((again.body as Envelope<AttendanceSaveResult>).data?.changed).toBe(0);
    expect(await AuditLogModel.countDocuments({ entity: 'attendance' })).toBe(2);
  });

  it('has a unique index on course, student and day', async () => {
    const riya = await createStudent('Riya Sharma');
    await mark(today, [[riya, 'present']]);
    await expect(
      AttendanceModel.create({
        branchId,
        courseId: maths._id,
        studentId: riya.id,
        date: today,
        status: 'absent',
      }),
    ).rejects.toMatchObject({ code: 11000 });
    expect(await AttendanceModel.countDocuments({})).toBe(1);
  });

  it('keeps one record each when the same day is saved twice at once', async () => {
    const riya = await createStudent('Riya Sharma');
    const kabir = await createStudent('Kabir Singh');
    const marks: Marks = [
      [riya, 'present'],
      [kabir, 'late'],
    ];
    const results = await Promise.all([save(today, marks), save(today, marks)]);
    expect(results.map((res) => res.status)).toEqual([200, 200]);
    expect(await AttendanceModel.countDocuments({})).toBe(2);
  });

  it('refuses a day that has not come yet', async () => {
    const riya = await createStudent('Riya Sharma');
    const res = await save(addDays(today, 1), [[riya, 'present']]);
    expect(res.status).toBe(400);
    expect((res.body as Envelope).error?.fields?.date?.[0]).toContain('has not come yet');
    expect(await AttendanceModel.countDocuments({})).toBe(0);
  });

  it('refuses a student who is not in the course, and saves nobody', async () => {
    const riya = await createStudent('Riya Sharma');
    const outsider = await createStudent('Science Only', {
      courses: [await createCourse('Science')],
    });
    const res = await save(today, [
      [riya, 'present'],
      [outsider, 'present'],
    ]);
    expect(res.status).toBe(400);
    expect((res.body as Envelope).error?.fields?.['marks.1.studentId']?.[0]).toContain(
      'was not in this course',
    );
    expect(await AttendanceModel.countDocuments({})).toBe(0);
  });

  it('refuses the same student twice and an unknown status', async () => {
    const riya = await createStudent('Riya Sharma');
    const twice = await save(today, [
      [riya, 'present'],
      [riya, 'absent'],
    ]);
    expect(twice.status).toBe(400);

    const unknown = await request(app)
      .put('/api/v1/admin/attendance')
      .set(bearer(admin))
      .send({
        branchId,
        courseId: maths.id,
        date: today,
        marks: [{ studentId: riya.id, status: 'sick' }],
      });
    expect(unknown.status).toBe(400);
  });

  it('clears a day that was marked by mistake', async () => {
    const riya = await createStudent('Riya Sharma');
    await mark(today, [[riya, 'present']]);
    await mark(yesterday, [[riya, 'absent']]);

    const res = await request(app)
      .delete('/api/v1/admin/attendance')
      .query({ branchId, courseId: maths.id, date: today })
      .set(bearer(admin));
    expect(res.status).toBe(200);
    const cleared = (res.body as Envelope<AttendanceRoster>).data as AttendanceRoster;
    expect(cleared.markedAt).toBeNull();
    expect(cleared.students[0]?.status).toBeNull();

    // The other day is untouched.
    const left = await AttendanceModel.find({}).lean();
    expect(left.map((record) => record.date)).toEqual([yesterday]);
    expect(await AuditLogModel.countDocuments({ action: 'attendance.cleared' })).toBe(1);
  });

  it('stops a course with attendance from being deleted', async () => {
    const riya = await createStudent('Riya Sharma');
    await mark(today, [[riya, 'present']]);
    // Even with the enrollment gone, the attendance alone keeps the course.
    await EnrollmentModel.deleteMany({});

    const res = await request(app).delete(`/api/v1/admin/courses/${maths.id}`).set(bearer(admin));
    expect(res.status).toBe(409);
    expect((res.body as Envelope).error?.code).toBe('COURSE_IN_USE');
    expect((res.body as Envelope).error?.message).toContain('Attendance has been marked');
  });
});

// ---------- The email to the family ----------

describe('the "marked absent" email', () => {
  it('is off until the teacher turns it on', async () => {
    const settings = await request(app).get('/api/v1/admin/settings/attendance').set(bearer(admin));
    expect((settings.body as Envelope<AttendanceSettings>).data).toEqual({
      emailParentOnAbsent: false,
    });

    const riya = await createStudent('Riya Sharma', { parentEmail: 'anita@example.com' });
    await mark(today, [[riya, 'absent']]);
    expect(await JobModel.countDocuments({})).toBe(0);
  });

  it('goes to the family once, when a student is newly marked absent', async () => {
    await turnOnAbsentEmail();
    expect(await AuditLogModel.countDocuments({ action: 'settings.attendance_updated' })).toBe(1);

    const riya = await createStudent('Riya Sharma', {
      email: 'riya@example.com',
      parentEmail: 'anita@example.com',
    });
    const kabir = await createStudent('Kabir Singh', { parentEmail: 'singh@example.com' });
    const noEmail = await createStudent('No Email');

    const res = await save(today, [
      [riya, 'absent'],
      [kabir, 'present'],
      [noEmail, 'absent'],
    ]);
    expect((res.body as Envelope<AttendanceSaveResult>).data?.absentEmails).toBe(1);

    const jobs = await JobModel.find({}).lean();
    expect(jobs).toHaveLength(1);
    const payload = jobs[0]?.payload as { to: string[]; subject: string; text: string };
    expect(payload.to.sort()).toEqual(['anita@example.com', 'riya@example.com']);
    expect(payload.subject).toContain('Marked absent');
    expect(payload.text).toContain('Riya Sharma was marked absent from CBSE-8-Mathematics');

    // Saving the day again does not write to Riya's family a second time, but a
    // student who is changed to absent now does get one.
    await mark(today, [
      [riya, 'absent'],
      [kabir, 'absent'],
      [noEmail, 'absent'],
    ]);
    const after = await JobModel.find({}).sort({ createdAt: 1 }).lean();
    expect(after).toHaveLength(2);
    expect((after[1]?.payload as { to: string[] }).to).toEqual(['singh@example.com']);
  });

  it('is not sent for a day further back than yesterday', async () => {
    await turnOnAbsentEmail();
    const riya = await createStudent('Riya Sharma', { parentEmail: 'anita@example.com' });
    await mark(addDays(today, -2), [[riya, 'absent']]);
    expect(await JobModel.countDocuments({})).toBe(0);

    await mark(yesterday, [[riya, 'absent']]);
    expect(await JobModel.countDocuments({})).toBe(1);
  });
});

// ---------- Reports ----------

describe('the admin reports', () => {
  // Riya: 6 present, 2 late, 2 absent, 2 excused in Mathematics: 80%.
  // Kabir: 1 present, 2 absent in Mathematics: 33.3%.
  async function fillTwelveDays(): Promise<{ riya: TestStudent; kabir: TestStudent }> {
    const riya = await createStudent('Riya Sharma');
    const kabir = await createStudent('Kabir Singh');
    const pattern: AttendanceStatus[] = [
      'present',
      'present',
      'present',
      'present',
      'present',
      'present',
      'late',
      'late',
      'absent',
      'absent',
      'excused',
      'excused',
    ];
    for (const [index, status] of pattern.entries()) {
      const marks: Marks = [[riya, status]];
      if (index < 3) marks.push([kabir, index === 0 ? 'present' : 'absent']);
      await mark(addDays(today, -index), marks);
    }
    return { riya, kabir };
  }

  it('lists each student with counts and the % from the formula', async () => {
    await fillTwelveDays();
    const body = await report({ courseId: maths.id });
    expect(body.meta).toEqual({ page: 1, limit: 20, total: 2 });
    expect(body.data?.map((row) => row.name)).toEqual(['Kabir Singh', 'Riya Sharma']);
    const riya = body.data?.find((row) => row.name === 'Riya Sharma');
    expect(riya).toMatchObject({
      counts: { present: 6, late: 2, absent: 2, excused: 2 },
      percent: 80,
      branchName: 'Sector 17',
      students: null,
    });
    expect(body.data?.find((row) => row.name === 'Kabir Singh')?.percent).toBe(33.3);

    const lowest = await report({ sort: 'lowest' });
    expect(lowest.data?.map((row) => row.name)).toEqual(['Kabir Singh', 'Riya Sharma']);
  });

  it('covers only the dates asked for, and the last 30 days when none are', async () => {
    const { riya } = await fillTwelveDays();
    await AttendanceModel.create({
      branchId,
      courseId: maths._id,
      studentId: riya.id,
      date: addDays(today, -40),
      status: 'absent',
    });

    const usual = await report({ studentId: riya.id });
    expect(usual.data?.[0]?.counts.absent).toBe(2);

    const wide = await report({ studentId: riya.id, from: addDays(today, -60), to: today });
    expect(wide.data?.[0]?.counts.absent).toBe(3);

    const narrow = await report({ studentId: riya.id, from: addDays(today, -2), to: today });
    expect(narrow.data?.[0]?.counts).toEqual({ present: 3, late: 0, absent: 0, excused: 0 });

    const backwards = await request(app)
      .get('/api/v1/admin/attendance/report')
      .query({ from: today, to: yesterday })
      .set(bearer(admin));
    expect(backwards.status).toBe(400);
    const tooLong = await request(app)
      .get('/api/v1/admin/attendance/report')
      .query({ from: addDays(today, -400), to: today })
      .set(bearer(admin));
    expect(tooLong.status).toBe(400);
  });

  it('groups by course and filters by branch', async () => {
    const { riya } = await fillTwelveDays();
    const science = await createCourse('Science');
    await EnrollmentModel.create({
      studentId: riya.id,
      courseId: science._id,
      branchId,
      monthlyFee: 100000,
      startDate: '2020-01-01',
      isActive: true,
    });
    await mark(today, [[riya, 'absent']], science);

    const body = await report({ groupBy: 'course' });
    expect(body.data?.map((row) => [row.name, row.students])).toEqual([
      ['CBSE-8-Mathematics', 2],
      ['CBSE-8-Science', 1],
    ]);
    expect(body.data?.[1]).toMatchObject({ percent: 0, admissionNo: null });

    const other = (await createBranch({ name: 'Mohali' })).id;
    const elsewhere = await report({ groupBy: 'course', branchId: other });
    expect(elsewhere.data).toEqual([]);
  });

  it('adds everything up in the summary', async () => {
    await fillTwelveDays();
    const res = await request(app)
      .get('/api/v1/admin/attendance/summary')
      .query({ courseId: maths.id })
      .set(bearer(admin));
    expect(res.status).toBe(200);
    const summary = (res.body as Envelope<AttendanceSummary>).data as AttendanceSummary;
    expect(summary.counts).toEqual({ present: 7, late: 2, absent: 4, excused: 2 });
    // 9 attended out of 15 marked − 2 excused.
    expect(summary.percent).toBe(69.2);
    expect(summary.days).toBe(12);
    expect(summary.to).toBe(today);
    expect(summary.from).toBe(addDays(today, -29));
  });

  it('downloads the same rows as a CSV file that a spreadsheet cannot run', async () => {
    const { riya } = await fillTwelveDays();
    // A name that a spreadsheet would read as a formula.
    const trick = await createStudent('=HYPERLINK("http://bad.example","Click")');
    await mark(today, [
      [riya, 'present'],
      [trick, 'present'],
    ]);

    const res = await request(app)
      .get('/api/v1/admin/attendance/report.csv')
      .query({ courseId: maths.id })
      .set(bearer(admin));
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toContain(
      `attendance-by-student-${addDays(today, -29)}-to-${today}.csv`,
    );
    // The file starts with the invisible mark that tells Excel it is UTF-8.
    expect(res.text.charCodeAt(0)).toBe(0xfeff);
    const lines = res.text.slice(1).trim().split('\r\n');
    expect(lines[0]).toBe(
      'Student,Admission no.,Branch,Present,Absent,Late,Excused,Days marked,Attendance %',
    );
    expect(lines).toHaveLength(4);
    expect(lines.find((line) => line.startsWith('Riya Sharma'))).toMatch(
      /^Riya Sharma,SS-2026-\d{4},Sector 17,6,2,2,2,12,80$/,
    );
    // The leading apostrophe makes the cell plain text; the quotes inside are doubled.
    expect(lines.some((line) => line.startsWith(`"'=HYPERLINK(""http://bad.example""`))).toBe(true);

    const byCourse = await request(app)
      .get('/api/v1/admin/attendance/report.csv')
      .query({ groupBy: 'course' })
      .set(bearer(admin));
    expect(byCourse.text).toContain('Course,Students,Present');
  });
});

// ---------- The student's own view ----------

describe("a student's attendance", () => {
  it('shows only their own records', async () => {
    const riya = await createStudent('Riya Sharma');
    const kabir = await createStudent('Kabir Singh');
    await mark(today, [
      [riya, 'present'],
      [kabir, 'absent'],
    ]);
    await mark(yesterday, [[kabir, 'absent']]);

    const mine = await overview(await riya.token());
    expect(mine.range.counts).toEqual({ present: 1, late: 0, absent: 0, excused: 0 });
    expect(mine.days).toHaveLength(1);
    expect(mine.days[0]).toMatchObject({ date: today, status: 'present' });

    const theirs = await overview(await kabir.token());
    expect(theirs.range.counts.absent).toBe(2);
    expect(theirs.range.percent).toBe(0);
  });

  it('cannot be read by another student, and the admin pages are closed to students', async () => {
    const riya = await createStudent('Riya Sharma');
    const kabir = await createStudent('Kabir Singh');
    await mark(today, [[kabir, 'absent']]);
    const token = await riya.token();

    // There is no address that takes a student's id for the student's side: the admin
    // routes are the only ones that do, and a student is refused there.
    const adminRoutes = [
      `/api/v1/admin/students/${kabir.id}/attendance`,
      `/api/v1/admin/attendance/roster?branchId=${branchId}&courseId=${maths.id}&date=${today}`,
      '/api/v1/admin/attendance/report',
      '/api/v1/admin/attendance/report.csv',
      '/api/v1/admin/attendance/summary',
      '/api/v1/admin/settings/attendance',
    ];
    for (const path of adminRoutes) {
      const res = await request(app).get(path).set(bearer(token));
      expect(res.status, path).toBe(403);
    }
    const write = await request(app)
      .put('/api/v1/admin/attendance')
      .set(bearer(token))
      .send({
        branchId,
        courseId: maths.id,
        date: today,
        marks: [{ studentId: riya.id, status: 'present' }],
      });
    expect(write.status).toBe(403);

    // An id in the query changes nothing: the student is taken from the login.
    const tried = await request(app)
      .get('/api/v1/me/attendance')
      .query({ studentId: kabir.id })
      .set(bearer(token));
    expect((tried.body as Envelope<AttendanceOverview>).data?.days).toEqual([]);

    expect((await request(app).get('/api/v1/me/attendance')).status).toBe(401);
    expect((await request(app).get('/api/v1/me/attendance').set(bearer(admin))).status).toBe(403);
  });

  it('gives the months, the courses and each day', async () => {
    const science = await createCourse('Science');
    const riya = await createStudent('Riya Sharma', { courses: [maths, science] });
    await mark(today, [[riya, 'present']]);
    await mark(today, [[riya, 'absent']], science);
    await mark(yesterday, [[riya, 'late']]);
    // Well inside the six months, in an earlier month, and outside the last 30 days.
    const earlier = addDays(today, -45);
    await AttendanceModel.create({
      branchId,
      courseId: maths._id,
      studentId: riya.id,
      date: earlier,
      status: 'excused',
    });

    const mine = await overview(await riya.token());
    expect(mine.to).toBe(today);
    expect(mine.from.endsWith('-01')).toBe(true);
    expect(mine.months).toHaveLength(6);
    expect(mine.months.at(-1)?.month).toBe(today.slice(0, 7));
    expect(mine.months.find((month) => month.month === earlier.slice(0, 7))?.counts.excused).toBe(
      1,
    );

    expect(mine.range.counts).toEqual({ present: 1, late: 1, absent: 1, excused: 1 });
    // 2 attended out of 4 marked − 1 excused.
    expect(mine.range.percent).toBe(66.7);
    expect(mine.last30.counts).toEqual({ present: 1, late: 1, absent: 1, excused: 0 });

    expect(mine.courses.map((course) => [course.courseName, course.percent])).toEqual([
      ['CBSE-8-Mathematics', 100],
      ['CBSE-8-Science', 0],
    ]);

    expect(mine.days.map((day) => day.date)).toEqual([earlier, yesterday, today]);
    const todayRow = mine.days.at(-1);
    // Absent from one of the two classes shows the day as absent.
    expect(todayRow?.status).toBe('absent');
    expect(todayRow?.marks.map((item) => [item.courseName, item.status])).toEqual([
      ['CBSE-8-Mathematics', 'present'],
      ['CBSE-8-Science', 'absent'],
    ]);
  });

  it('lets the admin see the same view of any student', async () => {
    const riya = await createStudent('Riya Sharma');
    await mark(today, [[riya, 'late']]);
    const res = await request(app)
      .get(`/api/v1/admin/students/${riya.id}/attendance`)
      .set(bearer(admin));
    expect(res.status).toBe(200);
    expect((res.body as Envelope<AttendanceOverview>).data?.range).toEqual({
      counts: { present: 0, late: 1, absent: 0, excused: 0 },
      percent: 100,
    });

    const missing = await request(app)
      .get(`/api/v1/admin/students/${'b'.repeat(24)}/attendance`)
      .set(bearer(admin));
    expect(missing.status).toBe(404);
  });
});
