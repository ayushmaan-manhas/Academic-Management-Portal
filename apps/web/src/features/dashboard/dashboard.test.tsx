import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  formatFeePeriod,
  type AdminDashboard,
  type AttendanceCounts,
  type FeeMonth,
  type StudentDashboard,
  type UserRole,
} from '@study-shack/shared';
import { addDays, addMonths, formatDate, todayInIst } from '../../lib/dates.ts';
import { AdminDashboardPage } from '../../pages/admin/admin-dashboard-page.tsx';
import { AdminAppointmentsPage } from '../../pages/admin/appointments/admin-appointments-page.tsx';
import { AdminFeesPage } from '../../pages/admin/fees/admin-fees-page.tsx';
import { AdminMessagesPage } from '../../pages/admin/messages/admin-messages-page.tsx';
import { AdminStudentsPage } from '../../pages/admin/students/admin-students-page.tsx';
import { StudentDashboardPage } from '../../pages/student/student-dashboard-page.tsx';
import { makeSession, makeUser, mockApi, type ApiMock } from '../../test/api-mock.ts';
import { renderRoutes } from '../../test/render.tsx';
import { applySession, resetAuthStoreForTests } from '../auth/auth-store.ts';

let api: ApiMock;
const TODAY = todayInIst();
const THIS_MONTH = TODAY.slice(0, 7);
const SECTOR_17 = '64b0000000000000000000a1';
const MOHALI = '64b0000000000000000000a2';
const MAMUN = '64b0000000000000000000a3';

const counts = (present: number, absent = 0, late = 0, excused = 0): AttendanceCounts => ({
  present,
  absent,
  late,
  excused,
});

function signInAs(role: UserRole, name: string): void {
  applySession(makeSession(makeUser({ role, name })));
}

beforeEach(() => {
  api = mockApi();
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetAuthStoreForTests();
});

// ---------- The teacher's dashboard ----------

// Twelve months ending with this one, oldest first. Only the last two have fees.
function feeMonths(): FeeMonth[] {
  const first = `${THIS_MONTH}-01`;
  return Array.from({ length: 12 }, (_, index) => {
    const month = addMonths(first, index - 11).slice(0, 7);
    if (index === 11) {
      return { month, billed: 1500000, collected: 1200000, outstanding: 300000, dues: 10 };
    }
    if (index === 10) {
      return { month, billed: 900000, collected: 900000, outstanding: 0, dues: 6 };
    }
    return { month, billed: 0, collected: 0, outstanding: 0, dues: 0 };
  });
}

const adminDashboard = (overrides: Partial<AdminDashboard> = {}): AdminDashboard => ({
  today: TODAY,
  queues: {
    registrations: 3,
    payments: 2,
    messages: 4,
    overdue: { count: 5, amount: 750000 },
    appointmentsToday: { total: 6, active: 4, toConfirm: 1, cancelled: 2 },
  },
  fees: feeMonths(),
  attendance: {
    from: `${THIS_MONTH}-01`,
    to: TODAY,
    overall: { counts: counts(90, 10), percent: 90 },
    branches: [
      {
        branchId: MAMUN,
        branchName: 'Mamun',
        counts: counts(0),
        percent: null,
      },
      {
        branchId: SECTOR_17,
        branchName: 'Sector 17',
        counts: counts(90, 10),
        percent: 90,
      },
    ],
  },
  students: {
    total: 41,
    branches: [
      { branchId: MOHALI, branchName: 'Phase 7', city: 'Mohali', students: 1 },
      { branchId: SECTOR_17, branchName: 'Sector 17', city: 'Chandigarh', students: 40 },
    ],
  },
  activity: [
    {
      id: 'log1',
      actorId: 'u1',
      actorName: 'Asha Rao',
      action: 'payment.verify',
      entity: 'payment',
      entityId: 'p1',
      summary: 'Verified a payment of ₹1,500.00 from Riya Sharma',
      at: '2026-12-08T04:30:00.000Z',
    },
  ],
  ...overrides,
});

function openAdminDashboard(data: AdminDashboard = adminDashboard()) {
  signInAs('admin', 'Asha Rao');
  api.on('GET /admin/dashboard', { data });
  return renderRoutes([{ path: '/admin', element: <AdminDashboardPage /> }], '/admin');
}

describe('the admin dashboard', () => {
  it('counts what is waiting, and each tile opens the list it counts', async () => {
    openAdminDashboard();

    const tile = async (name: RegExp) => screen.findByRole('link', { name });
    const registrations = await tile(/^Registrations to answer/);
    expect(registrations).toHaveTextContent('3');
    expect(registrations).toHaveAttribute('href', '/admin/registrations');

    const payments = await tile(/^Payments to verify/);
    expect(payments).toHaveTextContent('2');
    expect(payments).toHaveAttribute('href', '/admin/fees?tab=verify');

    const visits = await tile(/^Visits today/);
    expect(visits).toHaveTextContent('6');
    expect(visits).toHaveTextContent('4 still on, 1 to confirm');
    expect(visits).toHaveAttribute('href', `/admin/appointments?date=${TODAY}`);

    const overdue = await tile(/^Overdue fees/);
    expect(overdue).toHaveTextContent('5');
    expect(overdue).toHaveTextContent('₹7,500.00');
    expect(overdue).toHaveAttribute('href', '/admin/fees?show=overdue');

    const messages = await tile(/^New messages/);
    expect(messages).toHaveTextContent('4');
    expect(messages).toHaveAttribute('href', '/admin/messages?status=new');
  });

  it('greets the teacher by her first name', async () => {
    openAdminDashboard();
    expect(await screen.findByRole('heading', { level: 2 })).toHaveTextContent(/, Asha$/);
  });

  it('draws the fees of twelve months, with a legend and the same figures as a table', async () => {
    const user = userEvent.setup();
    openAdminDashboard();

    const table = await screen.findByRole('table', {
      name: 'Fees collected and still open, month by month',
    });
    // The heading row and one row for each month.
    expect(within(table).getAllByRole('row')).toHaveLength(13);
    const newest = within(table).getByRole('row', {
      name: new RegExp(formatFeePeriod(THIS_MONTH)),
    });
    expect(newest).toHaveTextContent('₹15,000.00');
    expect(newest).toHaveTextContent('₹12,000.00');
    expect(newest).toHaveTextContent('₹3,000.00');

    // The sums over the twelve months.
    expect(screen.getByText('₹21,000')).toBeInTheDocument();
    expect(screen.getAllByText('Collected').length).toBeGreaterThan(1);
    expect(screen.getAllByText('Still open').length).toBeGreaterThan(1);

    // The newest month is shown to begin with; pressing a bar shows that month.
    expect(screen.getByText('10 fees asked for')).toBeInTheDocument();
    const before = addMonths(`${THIS_MONTH}-01`, -1).slice(0, 7);
    await user.click(
      screen.getByRole('button', {
        name: `${formatFeePeriod(before)}: ₹9,000.00 collected, ₹0.00 still open`,
      }),
    );
    expect(screen.getByText('6 fees asked for')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: new RegExp(`^${formatFeePeriod(before)}`) }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows each branch’s attendance, and says so when a branch has nothing marked', async () => {
    openAdminDashboard();

    const list = await screen.findByRole('list', { name: 'Attendance of each branch this month' });
    const rows = within(list).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Mamun');
    expect(rows[0]).toHaveTextContent('Nothing marked');
    expect(rows[1]).toHaveTextContent('Sector 17');
    expect(rows[1]).toHaveTextContent('90%');
    expect(screen.getByText('across every branch')).toBeInTheDocument();
    expect(
      screen.getByText(`${formatDate(`${THIS_MONTH}-01`)} to ${formatDate(TODAY)}`),
    ).toBeInTheDocument();
  });

  it('counts the students of each branch, with a way to that branch’s list', async () => {
    openAdminDashboard();

    const list = await screen.findByRole('list', { name: 'Students in each branch' });
    const mohali = within(list).getByRole('link', { name: /Phase 7, Mohali/ });
    expect(mohali).toHaveTextContent('1 student');
    expect(mohali).toHaveAttribute('href', `/admin/students?branch=${MOHALI}`);
    expect(within(list).getByRole('link', { name: /Sector 17, Chandigarh/ })).toHaveTextContent(
      '40 students',
    );
    expect(screen.getByText('41 students with an active login')).toBeInTheDocument();
  });

  it('lists the newest changes from the audit log', async () => {
    openAdminDashboard();
    expect(
      await screen.findByText('Verified a payment of ₹1,500.00 from Riya Sharma'),
    ).toBeInTheDocument();
  });

  it('has a designed state for an academy with nothing in it yet', async () => {
    openAdminDashboard(
      adminDashboard({
        queues: {
          registrations: 0,
          payments: 0,
          messages: 0,
          overdue: { count: 0, amount: 0 },
          appointmentsToday: { total: 0, active: 0, toConfirm: 0, cancelled: 0 },
        },
        fees: feeMonths().map((month) => ({
          ...month,
          billed: 0,
          collected: 0,
          outstanding: 0,
          dues: 0,
        })),
        attendance: {
          from: `${THIS_MONTH}-01`,
          to: TODAY,
          overall: { counts: counts(0), percent: null },
          branches: [],
        },
        students: { total: 0, branches: [] },
        activity: [],
      }),
    );

    expect(await screen.findByText('No fees in these months')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Send a fee reminder' })).toHaveAttribute(
      'href',
      '/admin/fees/remind',
    );
    expect(screen.getByText('Nothing marked this month')).toBeInTheDocument();
    expect(screen.getByText('No branches yet')).toBeInTheDocument();
    expect(screen.getByText('Nothing yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /^Visits today/ })).toHaveTextContent('None booked');
    expect(screen.getByRole('link', { name: /^Overdue fees/ })).toHaveTextContent('None overdue');
  });

  it('says when it cannot load, and tries again', async () => {
    const user = userEvent.setup();
    signInAs('admin', 'Asha Rao');
    let fail = true;
    api.on('GET /admin/dashboard', () =>
      fail
        ? { status: 500, error: { code: 'SERVER_ERROR', message: 'Something went wrong.' } }
        : { data: adminDashboard() },
    );
    renderRoutes([{ path: '/admin', element: <AdminDashboardPage /> }], '/admin');

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your dashboard");
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: /^Registrations to answer/ })).toBeVisible();
  });
});

// ---------- The lists the tiles open ----------

// Each list reads its starting filter from the address, so it shows the rows the tile counted.
describe('a list opened from the admin dashboard', () => {
  const asked = (start: string): Promise<string> =>
    waitFor(() => {
      const call = api.calls.find((entry) => entry.path.startsWith(start));
      expect(call).toBeDefined();
      return call?.path ?? '';
    });

  beforeEach(() => {
    signInAs('admin', 'Asha Rao');
  });

  it('opens the fees on the overdue ones', async () => {
    renderRoutes([{ path: '/admin/fees', element: <AdminFeesPage /> }], '/admin/fees?show=overdue');
    expect(await asked('/admin/fee-dues?')).toContain('overdue=true');
    expect(screen.getByRole('radio', { name: 'Overdue' })).toBeChecked();
  });

  it('opens the fees on every status when the address asks for nothing', async () => {
    renderRoutes([{ path: '/admin/fees', element: <AdminFeesPage /> }], '/admin/fees');
    const path = await asked('/admin/fee-dues?');
    expect(path).not.toContain('overdue');
    expect(path).not.toContain('status');
  });

  it('opens the appointments on every booking of the day asked for', async () => {
    renderRoutes(
      [{ path: '/admin/appointments', element: <AdminAppointmentsPage /> }],
      `/admin/appointments?date=${TODAY}`,
    );
    const path = await asked('/admin/appointments?');
    expect(path).toContain(`from=${TODAY}`);
    expect(path).toContain(`to=${TODAY}`);
    expect(path).not.toContain('status=');
  });

  it('ignores a date that is not a date', async () => {
    renderRoutes(
      [{ path: '/admin/appointments', element: <AdminAppointmentsPage /> }],
      '/admin/appointments?date=tomorrow',
    );
    const path = await asked('/admin/appointments?');
    expect(path).toContain('status=pending');
    expect(path).not.toContain('from=');
  });

  it('opens the messages on the new ones', async () => {
    renderRoutes(
      [{ path: '/admin/messages', element: <AdminMessagesPage /> }],
      '/admin/messages?status=new',
    );
    expect(await asked('/admin/contact-messages?')).toContain('status=new');
  });

  it('opens the students on one branch', async () => {
    renderRoutes(
      [{ path: '/admin/students', element: <AdminStudentsPage /> }],
      `/admin/students?branch=${MOHALI}`,
    );
    const path = await asked('/admin/students?');
    expect(path).toContain(`branchId=${MOHALI}`);
    expect(path).toContain('status=active');
  });
});

// ---------- The student's dashboard ----------

const studentDashboard = (overrides: Partial<StudentDashboard> = {}): StudentDashboard => ({
  branch: { id: SECTOR_17, name: 'Sector 17', city: 'Chandigarh' },
  fees: {
    summary: {
      toPay: { count: 2, amount: 300000 },
      overdue: 0,
      beingChecked: 1,
      nextDueDate: addDays(TODAY, 5),
    },
    next: {
      id: 'due1',
      label: 'Fee for December 2026',
      amount: 150000,
      dueDate: addDays(TODAY, 5),
      overdue: false,
    },
  },
  attendance: {
    last30: { counts: counts(18, 1, 1), percent: 95 },
    months: Array.from({ length: 6 }, (_, index) => ({
      month: addMonths(`${THIS_MONTH}-01`, index - 5).slice(0, 7),
      counts: index === 5 ? counts(18, 1, 1) : counts(0),
      percent: index === 5 ? 95 : null,
    })),
    streak: 7,
  },
  unread: 3,
  notifications: [
    {
      id: 'n1',
      notificationId: 'm1',
      kind: 'announcement',
      event: null,
      title: 'Holiday on Friday',
      body: 'The academy is closed on Friday.',
      images: [],
      link: null,
      createdAt: '2026-12-01T04:30:00.000Z',
      readAt: null,
    },
    {
      id: 'n2',
      notificationId: 'm2',
      kind: 'announcement',
      event: null,
      title: 'Test next week',
      body: 'Revise chapters 4 and 5.',
      images: [],
      link: null,
      createdAt: '2026-11-28T04:30:00.000Z',
      readAt: '2026-11-28T06:00:00.000Z',
    },
  ],
  materials: [
    {
      id: 'mat1',
      courseId: 'course1',
      courseName: 'CBSE 10 Mathematics',
      title: 'Chapter 4 worksheet',
      links: 2,
      photos: 1,
      createdAt: '2026-12-02T04:30:00.000Z',
    },
  ],
  nextAppointment: {
    id: 'apt1',
    status: 'confirmed',
    startAt: '2027-01-05T11:30:00.000Z',
    endAt: '2027-01-05T12:00:00.000Z',
    branch: {
      id: SECTOR_17,
      slug: 'sector-17-chandigarh',
      name: 'Sector 17',
      addressLine: 'SCO 101, Sector 17',
      city: 'Chandigarh',
      phone: '9000000011',
    },
    visitor: {
      name: 'Meera Sharma',
      relation: 'student',
      phone: '9000000012',
      email: 'meera@example.com',
      board: 'CBSE',
      classLevel: '10',
    },
    purpose: 'progress',
    message: '',
    cancelReason: null,
    cancelledBy: null,
    canCancel: true,
    createdAt: '2026-12-01T04:30:00.000Z',
  },
  ...overrides,
});

function openStudentDashboard(data: StudentDashboard = studentDashboard()) {
  signInAs('student', 'Meera Sharma');
  api.on('GET /me/dashboard', { data });
  return renderRoutes([{ path: '/student', element: <StudentDashboardPage /> }], '/student');
}

describe('the student dashboard', () => {
  it('greets the student, and names the branch', async () => {
    openStudentDashboard();
    expect(
      await screen.findByText('You study at The Study Shack, Sector 17, Chandigarh.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent(/, Meera$/);
  });

  it('shows what to pay, how long is left, and the way to pay it', async () => {
    openStudentDashboard();

    expect(await screen.findByText('₹3,000.00')).toBeInTheDocument();
    expect(screen.getByText('To pay, 2 fees')).toBeInTheDocument();
    expect(screen.getByText('Due in 5 days')).toBeInTheDocument();
    expect(screen.getByText(`Due ${formatDate(addDays(TODAY, 5))}`)).toBeInTheDocument();
    expect(screen.getByText(/Fee for December 2026/)).toBeInTheDocument();
    expect(screen.getByText('1 more payment is being checked.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pay now' })).toHaveAttribute(
      'href',
      '/student/fees/due1',
    );
  });

  it('says in words when the fee is overdue', async () => {
    const dueDate = addDays(TODAY, -2);
    openStudentDashboard(
      studentDashboard({
        fees: {
          summary: {
            toPay: { count: 1, amount: 150000 },
            overdue: 1,
            beingChecked: 0,
            nextDueDate: dueDate,
          },
          next: {
            id: 'due1',
            label: 'Fee for November 2026',
            amount: 150000,
            dueDate,
            overdue: true,
          },
        },
      }),
    );
    expect(await screen.findByText('Overdue by 2 days')).toBeInTheDocument();
  });

  it('says so when there is nothing to pay', async () => {
    openStudentDashboard(
      studentDashboard({
        fees: {
          summary: {
            toPay: { count: 0, amount: 0 },
            overdue: 0,
            beingChecked: 0,
            nextDueDate: null,
          },
          next: null,
        },
      }),
    );
    expect(await screen.findByText('Nothing to pay')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Pay now' })).not.toBeInTheDocument();
  });

  it('shows the attendance of the last 30 days, with the run of classes attended', async () => {
    openStudentDashboard();

    expect(
      await screen.findByRole('img', { name: 'Attendance in the last 30 days: 95%' }),
    ).toBeInTheDocument();
    expect(screen.getByText('7 classes')).toBeInTheDocument();
    expect(screen.getByText(/in a row without an absence/)).toBeInTheDocument();
    expect(screen.getByRole('table', { name: 'Attendance month by month' })).toBeInTheDocument();
  });

  it('counts the unread notifications and lists the newest, marking the new ones', async () => {
    openStudentDashboard();

    const unread = await screen.findByRole('link', { name: /^Unread notifications/ });
    expect(unread).toHaveTextContent('3');
    expect(unread).toHaveAttribute('href', '/student/notifications');

    const holiday = screen.getByRole('link', { name: /Holiday on Friday/ });
    expect(holiday).toHaveTextContent('New');
    expect(screen.getByRole('link', { name: /Test next week/ })).not.toHaveTextContent('New');
  });

  it('lists the newest study material, each with the way to its course', async () => {
    openStudentDashboard();

    const material = await screen.findByRole('link', { name: /Chapter 4 worksheet/ });
    expect(material).toHaveTextContent('CBSE 10 Mathematics · 2 links, 1 photo');
    expect(material).toHaveAttribute('href', '/student/materials/course1');
  });

  it('shows the next visit with its status in words', async () => {
    openStudentDashboard();
    expect(await screen.findByText('Sector 17, Chandigarh')).toBeInTheDocument();
    expect(screen.getByText('Confirmed')).toBeInTheDocument();
  });

  it('has a designed state for a student with nothing yet', async () => {
    openStudentDashboard(
      studentDashboard({
        fees: {
          summary: {
            toPay: { count: 0, amount: 0 },
            overdue: 0,
            beingChecked: 0,
            nextDueDate: null,
          },
          next: null,
        },
        attendance: {
          last30: { counts: counts(0), percent: null },
          months: Array.from({ length: 6 }, (_, index) => ({
            month: addMonths(`${THIS_MONTH}-01`, index - 5).slice(0, 7),
            counts: counts(0),
            percent: null,
          })),
          streak: 0,
        },
        unread: 0,
        notifications: [],
        materials: [],
        nextAppointment: null,
      }),
    );

    expect(await screen.findByText('No attendance yet')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Attendance in the last 30 days: nothing marked yet' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/in a row/)).not.toBeInTheDocument();
    expect(screen.getByText('No notifications yet')).toBeInTheDocument();
    expect(screen.getByText('No study material yet')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Book a meeting' })).toHaveAttribute('href', '/book');
    expect(screen.getByRole('link', { name: /^Unread notifications/ })).toHaveTextContent(
      'You have read everything',
    );
  });

  it('says when it cannot load, and tries again', async () => {
    const user = userEvent.setup();
    signInAs('student', 'Meera Sharma');
    let fail = true;
    api.on('GET /me/dashboard', () =>
      fail
        ? { status: 500, error: { code: 'SERVER_ERROR', message: 'Something went wrong.' } }
        : { data: studentDashboard() },
    );
    renderRoutes([{ path: '/student', element: <StudentDashboardPage /> }], '/student');

    expect(await screen.findByRole('alert')).toHaveTextContent("Couldn't load your dashboard");
    fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'Pay now' })).toBeVisible();
  });
});
