import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { monthGrid, todayInIst } from '../lib/dates.ts';
import { mockApi, type ApiMock } from '../test/api-mock.ts';
import { makeBranch, renderRoutes } from '../test/render.tsx';
import { AdminAppointmentsPage } from './admin/appointments/admin-appointments-page.tsx';
import { BranchAppointmentHours } from './admin/branches/branch-appointment-hours.tsx';
import { BookPage } from './public/book-page.tsx';
import { ManageAppointmentPage } from './public/manage-appointment-page.tsx';
import { StudentAppointmentsPage } from './student/student-appointments-page.tsx';

const sector17 = makeBranch({ id: '64b000000000000000000001', name: 'Sector 17' });
const phase7 = makeBranch({ id: '64b000000000000000000003', name: 'Phase 7', city: 'Mohali' });

// 12 December 2026 is a Saturday. 10:30 and 11:00 UTC are 4:00 and 4:30 pm in India.
const FOUR = '2026-12-12T10:30:00.000Z';
const HALF_PAST_FOUR = '2026-12-12T11:00:00.000Z';
const slots = {
  slotMinutes: 30,
  minNoticeHours: 12,
  from: '2026-12-12',
  to: '2026-12-14',
  days: [
    {
      date: '2026-12-12',
      blockedReason: null,
      slots: [
        { startAt: FOUR, endAt: HALF_PAST_FOUR },
        { startAt: HALF_PAST_FOUR, endAt: '2026-12-12T11:30:00.000Z' },
      ],
    },
    { date: '2026-12-13', blockedReason: null, slots: [] },
    { date: '2026-12-14', blockedReason: 'Holiday', slots: [] },
  ],
};

const TOKEN = 'A'.repeat(43);
const booking = {
  id: '64d000000000000000000001',
  status: 'pending',
  startAt: HALF_PAST_FOUR,
  endAt: '2026-12-12T11:30:00.000Z',
  branch: {
    id: sector17.id,
    slug: sector17.slug,
    name: 'Sector 17',
    addressLine: 'SCO 101, Sector 17',
    city: 'Chandigarh',
    phone: '9000000011',
  },
  visitor: {
    name: 'Meera Sharma',
    relation: 'parent',
    phone: '9876543210',
    email: 'meera@example.com',
    board: '',
    classLevel: '',
  },
  purpose: 'admission',
  message: '',
  cancelReason: null,
  cancelledBy: null,
  canCancel: true,
  createdAt: '2026-12-07T09:52:00.000Z',
};
const adminBooking = {
  ...booking,
  adminNote: '',
  student: null,
  updatedAt: '2026-12-07T09:52:00.000Z',
};

let api: ApiMock;

beforeEach(() => {
  api = mockApi();
  api.on('GET /branches?limit=100', { data: [sector17, phase7] });
  api.on(`GET /branches/${sector17.id}/slots`, { data: slots });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('booking a visit', () => {
  function openBook(path = `/book?branch=${sector17.slug}`) {
    renderRoutes([{ path: '/book', element: <BookPage /> }], path);
    return userEvent.setup();
  }

  async function fillDetails(user: ReturnType<typeof userEvent.setup>): Promise<void> {
    await user.type(screen.getByLabelText('Your name'), 'Meera Sharma');
    await user.type(screen.getByLabelText('Phone'), '98765 43210');
    await user.type(screen.getByLabelText('Email'), 'meera@example.com');
  }

  it('offers the free times of the branch in the link, in India time', async () => {
    openBook();

    // The first day with a free time is chosen already; full and closed days cannot be.
    expect(await screen.findByRole('radio', { name: /12 December 2026, 2 times/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /13 December 2026, no times/ })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /14 December 2026, closed: Holiday/ })).toBeDisabled();
    expect(screen.getByRole('radio', { name: /4:00\spm/ })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: /4:30\spm/ })).toBeInTheDocument();
  });

  it('books the chosen time and gives a link to manage it', async () => {
    api.on('POST /appointments', { status: 201, data: { ...booking, manageToken: TOKEN } });
    const user = openBook();
    await user.click(await screen.findByRole('radio', { name: /4:30\spm/ }));
    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Request this time' }));

    expect(
      await screen.findByText('Thank you, Meera Sharma. Your request is with the teacher.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'View or cancel this booking' })).toHaveAttribute(
      'href',
      `/appointments/manage/${TOKEN}`,
    );

    const [call] = api.callsTo('POST /appointments');
    expect(call?.body).toMatchObject({
      branchId: sector17.id,
      // The moment itself is sent, so the server never has to guess a time zone.
      startAt: HALF_PAST_FOUR,
      visitor: {
        name: 'Meera Sharma',
        relation: 'parent',
        phone: '9876543210',
        email: 'meera@example.com',
      },
      purpose: 'admission',
    });
    // A visitor books without a login.
    expect(call?.headers.Authorization).toBeUndefined();
  });

  it('asks for a time before anything is sent', async () => {
    const user = openBook();
    await screen.findByRole('radio', { name: /4:30\spm/ });
    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Request this time' }));

    expect(await screen.findAllByRole('alert')).not.toHaveLength(0);
    expect(api.callsTo('POST /appointments')).toHaveLength(0);
  });

  it('keeps the form and asks for another time when the slot has just gone', async () => {
    api.on('POST /appointments', {
      status: 409,
      error: {
        code: 'SLOT_TAKEN',
        message: 'Someone has just booked that time. Please choose another.',
      },
    });
    const user = openBook();
    await user.click(await screen.findByRole('radio', { name: /4:30\spm/ }));
    await fillDetails(user);
    await user.click(screen.getByRole('button', { name: 'Request this time' }));

    expect(
      await screen.findByText('Someone has just booked that time. Please choose another.'),
    ).toBeInTheDocument();
    // What the visitor typed is still there, and no time is chosen any more.
    expect(screen.getByLabelText('Your name')).toHaveValue('Meera Sharma');
    expect(screen.getByRole('radio', { name: /4:30\spm/ })).not.toBeChecked();
    // The free times were fetched again.
    await waitFor(() =>
      expect(api.callsTo(`GET /branches/${sector17.id}/slots`).length).toBeGreaterThan(1),
    );
  });

  it('says so when a branch has no free times', async () => {
    api.on(`GET /branches/${phase7.id}/slots`, {
      data: { ...slots, days: [{ date: '2026-12-12', blockedReason: null, slots: [] }] },
    });
    openBook(`/book?branch=${phase7.id}`);

    expect(
      await screen.findByText('No times are open at this branch right now'),
    ).toBeInTheDocument();
  });
});

describe('the manage link', () => {
  function openManage() {
    renderRoutes(
      [{ path: '/appointments/manage/:token', element: <ManageAppointmentPage /> }],
      `/appointments/manage/${TOKEN}`,
    );
    return userEvent.setup();
  }

  it('shows the booking and cancels it with the reason given', async () => {
    api.on(`GET /appointments/manage/${TOKEN}`, { data: booking });
    api.on(`POST /appointments/manage/${TOKEN}/cancel`, ({ body }) => ({
      data: {
        ...booking,
        status: 'cancelled',
        canCancel: false,
        cancelledBy: 'visitor',
        cancelReason: (body as { reason: string }).reason,
      },
    }));
    const user = openManage();

    expect(await screen.findByText('Waiting for confirmation')).toBeInTheDocument();
    // The time is on the page, and again in the "cancel?" dialog that is not open yet.
    expect(screen.getAllByText(/12 December 2026, 4:30\spm/)[0]).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Cancel this booking' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cancel this booking?' });
    await user.type(within(dialog).getByLabelText('Reason (optional)'), 'We are out of town');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel the booking' }));

    expect(await screen.findByText('You cancelled this booking.', { exact: false })).toBeVisible();
    expect(screen.getByText('Cancelled')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel this booking' })).not.toBeInTheDocument();
    expect(api.callsTo(`POST /appointments/manage/${TOKEN}/cancel`)[0]?.body).toEqual({
      reason: 'We are out of town',
    });
  });

  it('explains a link that opens nothing', async () => {
    api.on(`GET /appointments/manage/${TOKEN}`, {
      status: 404,
      error: { code: 'NOT_FOUND', message: 'This booking was not found.' },
    });
    openManage();

    expect(await screen.findByText('This link does not open a booking')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Book a visit' })).toHaveAttribute('href', '/book');
  });
});

describe('a student’s own appointments', () => {
  const past = {
    ...booking,
    id: '64d000000000000000000002',
    status: 'completed',
    startAt: '2026-11-14T11:00:00.000Z',
    endAt: '2026-11-14T11:30:00.000Z',
    canCancel: false,
  };

  function openMine() {
    renderRoutes(
      [{ path: '/student/appointments', element: <StudentAppointmentsPage /> }],
      '/student/appointments',
    );
    return userEvent.setup();
  }

  it('shows what is coming up apart from earlier visits, and cancels by the booking’s id', async () => {
    api.on('GET /me/appointments', { data: [past, booking] });
    api.on(`POST /me/appointments/${booking.id}/cancel`, {
      data: { ...booking, status: 'cancelled', canCancel: false, cancelledBy: 'visitor' },
    });
    const user = openMine();

    const upcoming = (await screen.findByRole('heading', { name: 'Coming up' })).closest('section');
    const earlier = screen.getByRole('heading', { name: 'Earlier' }).closest('section');
    expect(within(upcoming as HTMLElement).getByText(/12 December 2026, 4:30\spm/)).toBeVisible();
    expect(within(earlier as HTMLElement).getByText('Completed')).toBeInTheDocument();
    // Only a booking that can still be cancelled offers the button.
    expect(screen.getAllByRole('button', { name: 'Cancel this booking' })).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Cancel this booking' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cancel this booking?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel the booking' }));

    // The student is known from the login, so only the reason is sent.
    await waitFor(() =>
      expect(api.callsTo(`POST /me/appointments/${booking.id}/cancel`)[0]?.body).toEqual({
        reason: '',
      }),
    );
  });

  it('invites a first booking when there are none', async () => {
    api.on('GET /me/appointments', { data: [] });
    openMine();

    expect(await screen.findByText('No appointments yet')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Book a meeting' })[0]).toHaveAttribute(
      'href',
      '/book',
    );
  });
});

describe('the admin’s Appointments screen', () => {
  const WAITING = 'GET /admin/appointments?page=1&limit=20&status=pending&order=asc';

  function openAppointments() {
    api.on(WAITING, { data: [adminBooking] });
    api.on('GET /admin/branches?page=1&limit=20', { data: [] });
    renderRoutes(
      [{ path: '/admin/appointments', element: <AdminAppointmentsPage /> }],
      '/admin/appointments',
    );
    return userEvent.setup();
  }

  async function openDrawer(user: ReturnType<typeof userEvent.setup>): Promise<HTMLElement> {
    const table = await screen.findByRole('table');
    await user.click(await within(table).findByRole('button', { name: /Open/ }));
    return screen.findByRole('dialog', { name: 'Booking for Meera Sharma' });
  }

  it('starts with the requests that are waiting, with their time in India', async () => {
    openAppointments();
    const table = await screen.findByRole('table');
    const row = (await within(table).findByText('Meera Sharma')).closest('tr');
    expect(within(row as HTMLElement).getByText(/4:30\spm/)).toBeInTheDocument();
    expect(within(row as HTMLElement).getByText(/Saturday,? 12 December 2026/)).toBeInTheDocument();
    expect(within(row as HTMLElement).getByText('Waiting for confirmation')).toBeInTheDocument();
  });

  it('confirms a request', async () => {
    api.on(`POST /admin/appointments/${booking.id}/confirm`, {
      data: { ...adminBooking, status: 'confirmed' },
    });
    const user = openAppointments();
    const drawer = await openDrawer(user);
    await user.click(within(drawer).getByRole('button', { name: 'Confirm' }));

    await waitFor(() => expect(within(drawer).getByText('Confirmed')).toBeInTheDocument());
    expect(api.callsTo(`POST /admin/appointments/${booking.id}/confirm`)).toHaveLength(1);
    // A meeting that has not happened yet cannot be marked as attended or missed.
    expect(within(drawer).queryByRole('button', { name: 'Completed' })).not.toBeInTheDocument();
  });

  it('will not cancel without a reason for the visitor', async () => {
    api.on(`POST /admin/appointments/${booking.id}/cancel`, ({ body }) => ({
      data: {
        ...adminBooking,
        status: 'cancelled',
        canCancel: false,
        cancelledBy: 'admin',
        cancelReason: (body as { reason: string }).reason,
      },
    }));
    const user = openAppointments();
    const drawer = await openDrawer(user);
    await user.click(within(drawer).getByRole('button', { name: 'Cancel booking' }));
    const dialog = await screen.findByRole('dialog', { name: 'Cancel this booking?' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel the booking' }));

    expect(
      await within(dialog).findByText('Say why in a few words, so the visitor knows.'),
    ).toBeInTheDocument();
    expect(api.callsTo(`POST /admin/appointments/${booking.id}/cancel`)).toHaveLength(0);

    await user.type(within(dialog).getByLabelText('Reason'), 'The teacher is unwell');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel the booking' }));

    await waitFor(() =>
      expect(api.callsTo(`POST /admin/appointments/${booking.id}/cancel`)[0]?.body).toEqual({
        reason: 'The teacher is unwell',
      }),
    );
    // The drawer around the dialog stays open, and now shows who cancelled and why.
    const notice = (await within(drawer).findByText('You cancelled this')).closest('[role]');
    expect(notice).toHaveTextContent('The teacher is unwell');
    expect(within(drawer).getByText('Cancelled')).toBeInTheDocument();
  });

  it('lists one day’s bookings when that day is pressed on the calendar', async () => {
    // The calendar asks for whole weeks around this month, Sunday to Saturday.
    const weeks = monthGrid(todayInIst());
    const from = weeks[0]?.[0] ?? '';
    const to = weeks.at(-1)?.at(-1) ?? '';
    const day = `${todayInIst().slice(0, 8)}15`;
    expect(new Date(`${from}T00:00:00Z`).getUTCDay()).toBe(0);
    api.on(`GET /admin/appointments/calendar?from=${from}&to=${to}`, {
      data: [{ date: day, pending: 2, confirmed: 1, closed: 0 }],
    });
    const user = openAppointments();
    await user.click(await screen.findByRole('radio', { name: 'Calendar' }));

    // Each count is said in words, not shown by colour alone.
    const button = await screen.findByRole('button', {
      name: /15 .*: 2 waiting, 1 confirmed, 0 finished or cancelled/,
    });
    await user.click(button);

    // Back on the list, with every status of that one day.
    await waitFor(() =>
      expect(
        api.callsTo(`GET /admin/appointments?page=1&limit=20&from=${day}&to=${day}&order=asc`),
      ).toHaveLength(1),
    );
    expect(screen.getByRole('button', { name: 'Show every day' })).toBeInTheDocument();
  });
});

describe('a branch’s appointment hours', () => {
  const branch = {
    ...makeBranch({ id: '64b0000000000000000000aa', name: 'Sector 22' }),
    isActive: true,
    appointmentHours: {
      weekly: [{ weekday: 1, start: '16:00', end: '19:00' }],
      blockedDates: [],
    },
    createdAt: '2026-12-07T09:00:00.000Z',
    updatedAt: '2026-12-07T09:00:00.000Z',
  };
  const HOURS = `PUT /admin/branches/${branch.id}/appointment-hours`;

  function openHours() {
    renderRoutes(
      [{ path: '/hours', element: <BranchAppointmentHours branch={branch} /> }],
      '/hours',
    );
    return userEvent.setup();
  }

  it('adds a row for the next day and saves the hours as numbers and clock times', async () => {
    api.on(HOURS, ({ body }) => ({ data: { ...branch, appointmentHours: body } }));
    const user = openHours();
    expect(screen.getByRole('combobox', { name: /Day/ })).toHaveTextContent('Monday');

    await user.click(screen.getByRole('button', { name: 'Add hours' }));
    expect(screen.getAllByRole('combobox', { name: /Day/ })[1]).toHaveTextContent('Tuesday');
    await user.click(screen.getByRole('button', { name: 'Save hours' }));

    await waitFor(() =>
      expect(api.callsTo(HOURS)[0]?.body).toEqual({
        weekly: [
          { weekday: 1, start: '16:00', end: '19:00' },
          { weekday: 2, start: '16:00', end: '19:00' },
        ],
        blockedDates: [],
      }),
    );
  });

  it('shows a clash with another branch beside the row it is about', async () => {
    api.on(HOURS, {
      status: 409,
      error: {
        code: 'HOURS_OVERLAP',
        message: 'These hours overlap your hours at another branch.',
        fields: { 'weekly.1.start': ['This overlaps your hours at Sector 17 on Tuesday.'] },
      },
    });
    const user = openHours();
    await user.click(screen.getByRole('button', { name: 'Add hours' }));
    await user.click(screen.getByRole('button', { name: 'Save hours' }));

    const message = await screen.findByText('This overlaps your hours at Sector 17 on Tuesday.');
    // The message sits in the second row, not the first.
    const rows = screen.getAllByRole('listitem');
    expect(rows[1]).toContainElement(message);
    expect(rows[0]).not.toContainElement(message);
  });

  it('refuses two rows that overlap on the same day, without asking the server', async () => {
    const user = openHours();
    await user.click(screen.getByRole('button', { name: 'Add hours' }));
    // Move the new row from Tuesday back to Monday, where the same hours already are.
    await user.click(screen.getAllByRole('combobox', { name: /Day/ })[1] as HTMLElement);
    await user.click(await screen.findByRole('option', { name: 'Monday' }));
    await user.click(screen.getByRole('button', { name: 'Save hours' }));

    expect(
      await screen.findByText('These hours overlap another row on Monday.'),
    ).toBeInTheDocument();
    expect(api.callsTo(HOURS)).toHaveLength(0);
  });
});
