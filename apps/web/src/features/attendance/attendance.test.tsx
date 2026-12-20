import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AdminCourse,
  AttendanceOverview,
  AttendanceReportRow,
  AttendanceRoster,
  AttendanceStatus,
  AttendanceSummary,
  RosterStudent,
  UserRole,
} from '@study-shack/shared';
import { Toaster } from '../../components/ui/index.ts';
import { addDays, formatLongDate, todayInIst } from '../../lib/dates.ts';
import { AdminAttendancePage } from '../../pages/admin/attendance/admin-attendance-page.tsx';
import { AttendanceSettingsCard } from '../../pages/admin/settings/attendance-settings-card.tsx';
import { StudentAttendancePage } from '../../pages/student/attendance/student-attendance-page.tsx';
import { makeSession, makeUser, mockApi, type ApiMock } from '../../test/api-mock.ts';
import { makeBranch, renderRoutes } from '../../test/render.tsx';
import { applySession, resetAuthStoreForTests } from '../auth/auth-store.ts';

let api: ApiMock;
const STAMP = '2026-12-01T03:30:00.000Z';
const BRANCH = { ...makeBranch({ name: 'Sector 17' }), isActive: true };
const COURSE_ID = '64b0000000000000000000c1';
const SCIENCE_ID = '64b0000000000000000000c2';
const MEERA = '64b0000000000000000000a1';
const KABIR = '64b0000000000000000000a2';
const today = todayInIst();
const yesterday = addDays(today, -1);

function makeCourse(overrides: Partial<AdminCourse> = {}): AdminCourse {
  return {
    id: COURSE_ID,
    name: 'CBSE-8-Mathematics',
    board: 'CBSE',
    classLevel: '8',
    subject: 'Mathematics',
    description: '',
    branches: [{ id: BRANCH.id, name: 'Sector 17', city: 'Chandigarh', isActive: true }],
    status: 'active',
    materialCount: 0,
    createdAt: STAMP,
    updatedAt: STAMP,
    ...overrides,
  };
}

const rosterStudent = (
  studentId: string,
  name: string,
  status: AttendanceStatus | null = null,
): RosterStudent => ({
  studentId,
  name,
  admissionNo: studentId === MEERA ? 'SS-2026-0001' : 'SS-2026-0002',
  photo: null,
  status,
  enrolled: true,
});

function makeRoster(overrides: Partial<AttendanceRoster> = {}): AttendanceRoster {
  return {
    branchId: BRANCH.id,
    branchName: 'Sector 17',
    courseId: COURSE_ID,
    courseName: 'CBSE-8-Mathematics',
    date: today,
    markedAt: null,
    students: [rosterStudent(KABIR, 'Kabir Singh'), rosterStudent(MEERA, 'Meera Sharma')],
    ...overrides,
  };
}

const rosterRoute = (date: string, courseId = COURSE_ID): string =>
  `GET /admin/attendance/roster?branchId=${BRANCH.id}&courseId=${courseId}&date=${date}`;

function signInAs(role: UserRole): void {
  applySession(makeSession(makeUser({ role, name: role === 'admin' ? 'Asha Rao' : 'Meera' })));
}

beforeEach(() => {
  api = mockApi();
  window.localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetAuthStoreForTests();
});

// ---------- Marking ----------

describe('marking a day', () => {
  function openMark(query = `?branch=${BRANCH.id}&course=${COURSE_ID}`) {
    signInAs('admin');
    api.on('GET /admin/branches?page=1&limit=100', { data: [BRANCH] });
    api.on('GET /admin/courses?status=active&page=1&limit=100', {
      data: [makeCourse(), makeCourse({ id: SCIENCE_ID, name: 'CBSE-8-Science' })],
      meta: { page: 1, limit: 100, total: 2 },
    });
    renderRoutes(
      [
        {
          path: '/admin/attendance',
          element: (
            <>
              <AdminAttendancePage />
              <Toaster />
            </>
          ),
        },
      ],
      `/admin/attendance${query}`,
    );
    return userEvent.setup();
  }

  const statusOf = (name: string): string | undefined => {
    const group = screen.getByRole('group', { name: `Attendance of ${name}` });
    return (
      within(group)
        .getAllByRole('radio')
        .find((radio) => (radio as HTMLInputElement).checked)
        ?.getAttribute('value') ?? undefined
    );
  };

  it('asks for a branch and a course before it shows a class', async () => {
    openMark('');
    expect(await screen.findByText('Choose a branch and a course')).toBeInTheDocument();
    expect(api.calls.some((call) => call.path.startsWith('/admin/attendance/roster'))).toBe(false);
  });

  it('starts everyone as present and saves the whole class in one request', async () => {
    api.on(rosterRoute(today), { data: makeRoster() });
    api.on('PUT /admin/attendance', {
      data: {
        roster: makeRoster({
          markedAt: new Date().toISOString(),
          students: [
            rosterStudent(KABIR, 'Kabir Singh', 'absent'),
            rosterStudent(MEERA, 'Meera Sharma', 'present'),
          ],
        }),
        changed: 2,
        absentEmails: 1,
      },
    });
    const user = openMark();

    expect(await screen.findByText(formatLongDate(today))).toBeInTheDocument();
    expect(screen.getByText(/not saved yet, everyone starts as present/)).toBeInTheDocument();
    expect(statusOf('Kabir Singh')).toBe('present');
    expect(statusOf('Meera Sharma')).toBe('present');

    const kabir = screen.getByRole('group', { name: 'Attendance of Kabir Singh' });
    await user.click(within(kabir).getByRole('radio', { name: 'Absent' }));
    expect(statusOf('Kabir Singh')).toBe('absent');

    await user.click(screen.getByRole('button', { name: 'Save attendance' }));
    expect(await screen.findByText('Attendance saved')).toBeInTheDocument();
    expect(screen.getByText('One family is being emailed about an absence.')).toBeInTheDocument();
    expect(api.callsTo('PUT /admin/attendance')[0]?.body).toEqual({
      branchId: BRANCH.id,
      courseId: COURSE_ID,
      date: today,
      marks: [
        { studentId: KABIR, status: 'absent' },
        { studentId: MEERA, status: 'present' },
      ],
    });

    // The saved day is on screen, with nothing left to save.
    expect(await screen.findByRole('button', { name: 'Saved' })).toBeDisabled();
    expect(statusOf('Kabir Singh')).toBe('absent');
    expect(screen.getByRole('button', { name: 'Clear this day' })).toBeInTheDocument();
  });

  it('marks with the keys P, A, L and E and moves to the next student', async () => {
    api.on(rosterRoute(today), { data: makeRoster() });
    const user = openMark();
    await screen.findByText(formatLongDate(today));

    const kabir = screen.getByRole('group', { name: 'Attendance of Kabir Singh' });
    within(kabir).getByRole('radio', { name: 'Present' }).focus();
    await user.keyboard('l');
    expect(statusOf('Kabir Singh')).toBe('late');

    // The focus is on Meera now, so the next key is hers.
    const meera = screen.getByRole('group', { name: 'Attendance of Meera Sharma' });
    expect(within(meera).getByRole('radio', { name: 'Present' })).toHaveFocus();
    await user.keyboard('E');
    expect(statusOf('Meera Sharma')).toBe('excused');

    await user.click(screen.getByRole('button', { name: 'Everyone present' }));
    expect(statusOf('Kabir Singh')).toBe('present');
    expect(statusOf('Meera Sharma')).toBe('present');
  });

  it('shows a saved day as it was saved, and a student who joined since as not marked', async () => {
    api.on(rosterRoute(today), {
      data: makeRoster({
        markedAt: '2026-12-08T10:30:00.000Z',
        students: [
          rosterStudent(KABIR, 'Kabir Singh', 'late'),
          rosterStudent(MEERA, 'Meera Sharma', null),
        ],
      }),
    });
    api.on('PUT /admin/attendance', {
      data: { roster: makeRoster({ markedAt: STAMP }), changed: 0, absentEmails: 0 },
    });
    const user = openMark();

    expect(await screen.findByText(/saved at/)).toBeInTheDocument();
    expect(statusOf('Kabir Singh')).toBe('late');
    expect(statusOf('Meera Sharma')).toBeUndefined();
    expect(screen.getByText('Not marked')).toBeInTheDocument();
    expect(screen.getByText(/One student has no mark for this day yet/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Saved' })).toBeDisabled();

    // A change makes it savable; the unmarked student is left out of the request.
    const kabir = screen.getByRole('group', { name: 'Attendance of Kabir Singh' });
    await user.click(within(kabir).getByRole('radio', { name: 'Present' }));
    await user.click(screen.getByRole('button', { name: 'Save attendance' }));
    await waitFor(() => expect(api.callsTo('PUT /admin/attendance')).toHaveLength(1));
    expect((api.callsTo('PUT /admin/attendance')[0]?.body as { marks: unknown }).marks).toEqual([
      { studentId: KABIR, status: 'present' },
    ]);
  });

  it('asks before leaving a day with changes that are not saved', async () => {
    api.on(rosterRoute(today), { data: makeRoster() });
    api.on(rosterRoute(today, SCIENCE_ID), {
      data: makeRoster({ courseId: SCIENCE_ID, courseName: 'CBSE-8-Science', students: [] }),
    });
    const user = openMark();
    await screen.findByText(formatLongDate(today));

    const kabir = screen.getByRole('group', { name: 'Attendance of Kabir Singh' });
    await user.click(within(kabir).getByRole('radio', { name: 'Absent' }));

    await user.click(screen.getByRole('combobox', { name: /^Course/ }));
    await user.click(screen.getByRole('option', { name: 'CBSE-8-Science' }));
    const dialog = await screen.findByRole('dialog', { name: 'Leave without saving?' });

    // Staying keeps the change.
    await user.click(within(dialog).getByRole('button', { name: 'Stay here' }));
    expect(statusOf('Kabir Singh')).toBe('absent');

    await user.click(screen.getByRole('combobox', { name: /^Course/ }));
    await user.click(screen.getByRole('option', { name: 'CBSE-8-Science' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Leave without saving?' })).getByRole(
        'button',
        { name: 'Leave without saving' },
      ),
    );
    expect(await screen.findByText('Nobody to mark')).toBeInTheDocument();
    expect(api.callsTo('PUT /admin/attendance')).toHaveLength(0);
  });

  it('asks before opening Reports with changes that are not saved', async () => {
    api.on(rosterRoute(today), { data: makeRoster() });
    const user = openMark();
    await screen.findByText(formatLongDate(today));

    const kabir = screen.getByRole('group', { name: 'Attendance of Kabir Singh' });
    await user.click(within(kabir).getByRole('radio', { name: 'Late' }));

    await user.click(screen.getByRole('tab', { name: 'Reports' }));
    const dialog = await screen.findByRole('dialog', { name: 'Leave without saving?' });
    await user.click(within(dialog).getByRole('button', { name: 'Stay here' }));
    // Still on the class, with the change kept.
    expect(screen.getByRole('tab', { name: 'Mark a day' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(statusOf('Kabir Singh')).toBe('late');

    await user.click(screen.getByRole('tab', { name: 'Reports' }));
    await user.click(
      within(await screen.findByRole('dialog', { name: 'Leave without saving?' })).getByRole(
        'button',
        { name: 'Leave without saving' },
      ),
    );
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Reports' })).toHaveAttribute('aria-selected', 'true'),
    );
    expect(api.callsTo('PUT /admin/attendance')).toHaveLength(0);
  });

  it('opens Reports without asking when nothing was changed', async () => {
    api.on(rosterRoute(today), { data: makeRoster() });
    const user = openMark();
    await screen.findByText(formatLongDate(today));

    await user.click(screen.getByRole('tab', { name: 'Reports' }));
    await waitFor(() =>
      expect(screen.getByRole('tab', { name: 'Reports' })).toHaveAttribute('aria-selected', 'true'),
    );
    expect(screen.queryByRole('dialog', { name: 'Leave without saving?' })).not.toBeInTheDocument();
  });

  it('clears a saved day after asking', async () => {
    api.on(rosterRoute(today), {
      data: makeRoster({
        markedAt: STAMP,
        students: [rosterStudent(KABIR, 'Kabir Singh', 'absent')],
      }),
    });
    const clearRoute = `DELETE /admin/attendance?branchId=${BRANCH.id}&courseId=${COURSE_ID}&date=${today}`;
    api.on(clearRoute, { data: makeRoster({ students: [rosterStudent(KABIR, 'Kabir Singh')] }) });
    const user = openMark();

    await user.click(await screen.findByRole('button', { name: 'Clear this day' }));
    const dialog = await screen.findByRole('dialog', { name: /^Clear / });
    await user.click(within(dialog).getByRole('button', { name: 'Clear this day' }));

    expect(await screen.findByText('The day was cleared')).toBeInTheDocument();
    expect(api.callsTo(clearRoute)).toHaveLength(1);
    expect(await screen.findByText(/not saved yet/)).toBeInTheDocument();
    expect(statusOf('Kabir Singh')).toBe('present');
  });

  it('says so when the class list cannot load', async () => {
    api.on(rosterRoute(today), {
      status: 404,
      error: { code: 'COURSE_NOT_FOUND', message: 'This course was not found.' },
    });
    openMark();
    expect(await screen.findByText('The class list could not load')).toBeInTheDocument();
    expect(screen.getByText('This course was not found.')).toBeInTheDocument();
  });
});

// ---------- Reports ----------

describe('the attendance reports', () => {
  const from = addDays(today, -29);
  const filters = (groupBy: string, sort = 'name'): string =>
    `groupBy=${groupBy}&sort=${sort}&from=${from}&to=${today}`;
  const row = (overrides: Partial<AttendanceReportRow>): AttendanceReportRow => ({
    id: MEERA,
    name: 'Meera Sharma',
    admissionNo: 'SS-2026-0001',
    branchName: 'Sector 17',
    students: null,
    counts: { present: 6, late: 2, absent: 2, excused: 2 },
    percent: 80,
    ...overrides,
  });
  const SUMMARY: AttendanceSummary = {
    from,
    to: today,
    counts: { present: 7, late: 2, absent: 4, excused: 2 },
    percent: 69.2,
    days: 12,
  };

  function openReports() {
    signInAs('admin');
    api.on('GET /admin/branches?page=1&limit=100', { data: [BRANCH] });
    api.on('GET /admin/courses?status=active&page=1&limit=100', {
      data: [makeCourse()],
      meta: { page: 1, limit: 100, total: 1 },
    });
    api.on(`GET /admin/attendance/report?${filters('student')}&page=1&limit=20`, {
      data: [
        row({}),
        row({
          id: KABIR,
          name: 'Kabir Singh',
          admissionNo: 'SS-2026-0002',
          counts: { present: 1, late: 0, absent: 2, excused: 0 },
          percent: 33.3,
        }),
      ],
      meta: { page: 1, limit: 20, total: 2 },
    });
    api.on(`GET /admin/attendance/summary?${filters('student')}`, { data: SUMMARY });
    renderRoutes(
      [{ path: '/admin/attendance', element: <AdminAttendancePage /> }],
      '/admin/attendance?tab=reports',
    );
    return userEvent.setup();
  }

  it('lists each student with counts, the % and a CSV download', async () => {
    openReports();
    const table = await screen.findByRole('table', { name: 'Attendance of each student' });
    const meera = within(table).getByRole('row', { name: /Meera Sharma/ });
    expect(within(meera).getByText('80%')).toBeInTheDocument();
    expect(within(meera).getByRole('link', { name: 'Meera Sharma' })).toHaveAttribute(
      'href',
      `/admin/students/${MEERA}`,
    );
    expect(within(table).getByText('33.3%')).toBeInTheDocument();

    // The figures for everything the filters let through.
    expect(await screen.findByText('69.2%')).toBeInTheDocument();
    expect(screen.getByText('9 of 13 attended')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Download CSV' })).toBeInTheDocument();
  });

  it('asks again when the grouping or the order changes', async () => {
    api.on(`GET /admin/attendance/report?${filters('course', 'lowest')}&page=1&limit=20`, {
      data: [
        row({
          id: COURSE_ID,
          name: 'CBSE-8-Mathematics',
          admissionNo: null,
          branchName: null,
          students: 2,
        }),
      ],
      meta: { page: 1, limit: 20, total: 1 },
    });
    api.on(`GET /admin/attendance/report?${filters('student', 'lowest')}&page=1&limit=20`, {
      data: [],
      meta: { page: 1, limit: 20, total: 0 },
    });
    api.on(`GET /admin/attendance/summary?${filters('student', 'lowest')}`, { data: SUMMARY });
    api.on(`GET /admin/attendance/summary?${filters('course', 'lowest')}`, { data: SUMMARY });
    const user = openReports();
    await screen.findByRole('table', { name: 'Attendance of each student' });

    await user.click(screen.getByRole('radio', { name: 'Lowest attendance first' }));
    await user.click(screen.getByRole('radio', { name: 'By course' }));

    const table = await screen.findByRole('table', { name: 'Attendance of each course' });
    expect(await within(table).findByText('CBSE-8-Mathematics')).toBeInTheDocument();
    expect(within(table).getByText('2 students')).toBeInTheDocument();
  });
});

// ---------- Settings ----------

describe('the attendance setting', () => {
  it('saves the switch the moment it is flipped', async () => {
    signInAs('admin');
    api.on('GET /admin/settings/attendance', { data: { emailParentOnAbsent: false } });
    api.on('PUT /admin/settings/attendance', { data: { emailParentOnAbsent: true } });
    renderRoutes(
      [
        {
          path: '/',
          element: (
            <>
              <AttendanceSettingsCard />
              <Toaster />
            </>
          ),
        },
      ],
      '/',
    );
    const user = userEvent.setup();

    const toggle = await screen.findByRole('switch', {
      name: /Email the family when a student is marked absent/,
    });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);

    expect(await screen.findByText('Families will be emailed about absences')).toBeInTheDocument();
    expect(api.callsTo('PUT /admin/settings/attendance')[0]?.body).toEqual({
      emailParentOnAbsent: true,
    });
    expect(toggle).toBeChecked();
  });
});

// ---------- The student's page ----------

describe('the student’s attendance', () => {
  const thisMonth = today.slice(0, 7);

  function makeOverview(overrides: Partial<AttendanceOverview> = {}): AttendanceOverview {
    return {
      from: `${thisMonth}-01`,
      to: today,
      last30: { counts: { present: 6, late: 2, absent: 2, excused: 2 }, percent: 80 },
      range: { counts: { present: 6, late: 2, absent: 2, excused: 2 }, percent: 80 },
      months: [
        { month: thisMonth, counts: { present: 1, late: 0, absent: 1, excused: 0 }, percent: 50 },
      ],
      courses: [
        {
          courseId: COURSE_ID,
          courseName: 'CBSE-8-Mathematics',
          counts: { present: 6, late: 2, absent: 0, excused: 2 },
          percent: 100,
        },
        {
          courseId: SCIENCE_ID,
          courseName: 'CBSE-8-Science',
          counts: { present: 0, late: 0, absent: 2, excused: 0 },
          percent: 0,
        },
      ],
      days: [
        {
          date: today,
          status: 'absent',
          marks: [
            { courseId: COURSE_ID, courseName: 'CBSE-8-Mathematics', status: 'present' },
            { courseId: SCIENCE_ID, courseName: 'CBSE-8-Science', status: 'absent' },
          ],
        },
      ],
      ...overrides,
    };
  }

  function openPage() {
    signInAs('student');
    renderRoutes(
      [{ path: '/student/attendance', element: <StudentAttendancePage /> }],
      '/student/attendance',
    );
    return userEvent.setup();
  }

  it('shows the last 30 days, the months, the courses and the calendar', async () => {
    api.on('GET /me/attendance', { data: makeOverview() });
    openPage();

    expect(
      await screen.findByRole('img', { name: 'Attendance in the last 30 days: 80%' }),
    ).toBeInTheDocument();

    // The month chart reads out as a table as well.
    const months = screen.getByRole('table', { name: 'Attendance month by month' });
    expect(within(months).getByText('50%')).toBeInTheDocument();

    expect(
      screen.getByText('CBSE-8-Mathematics', { selector: 'span.font-medium' }),
    ).toBeInTheDocument();
    expect(
      screen.getByText('10 classes marked: 6 present, 2 late, 0 absent, 2 excused'),
    ).toBeInTheDocument();

    // The newest marked day is chosen to begin with, and shows each class.
    const day = screen.getByRole('button', { name: `${formatLongDate(today)}: Absent` });
    expect(day).toHaveAttribute('aria-pressed', 'true');
    const details = screen.getByText(formatLongDate(today), { selector: 'p' }).parentElement;
    expect(details).not.toBeNull();
    expect(within(details as HTMLElement).getByText('CBSE-8-Science')).toBeInTheDocument();
    expect(within(details as HTMLElement).getByText('Absent')).toBeInTheDocument();
    expect(within(details as HTMLElement).getByText('Present')).toBeInTheDocument();
  });

  it('shows another day when it is chosen', async () => {
    // Only when yesterday is in the same month is it on the same calendar page as today.
    api.on('GET /me/attendance', {
      data: makeOverview({
        from: `${yesterday.slice(0, 7)}-01`,
        days: [
          {
            date: yesterday,
            status: 'late',
            marks: [{ courseId: COURSE_ID, courseName: 'CBSE-8-Mathematics', status: 'late' }],
          },
          ...makeOverview().days,
        ],
      }),
    });
    const user = openPage();

    await user.click(
      await screen.findByRole('button', { name: `${formatLongDate(yesterday)}: Late` }),
    );
    const details = screen.getByText(formatLongDate(yesterday), { selector: 'p' }).parentElement;
    expect(within(details as HTMLElement).getByText('Late')).toBeInTheDocument();
  });

  it('has an empty state before anything is marked', async () => {
    api.on('GET /me/attendance', {
      data: makeOverview({
        last30: { counts: { present: 0, late: 0, absent: 0, excused: 0 }, percent: null },
        range: { counts: { present: 0, late: 0, absent: 0, excused: 0 }, percent: null },
        courses: [],
        days: [],
      }),
    });
    openPage();
    expect(await screen.findByText('No attendance yet')).toBeInTheDocument();
  });

  it('offers to try again when it cannot load', async () => {
    api.on('GET /me/attendance', {
      status: 500,
      error: { code: 'INTERNAL', message: 'Something went wrong.' },
    });
    openPage();
    expect(await screen.findByText('The attendance could not load')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
