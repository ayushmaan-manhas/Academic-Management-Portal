import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  AdminFeeDue,
  AdminPayment,
  FeeDue,
  FeeDueTotals,
  Payment,
  UserRole,
} from '@study-shack/shared';
import { Toaster } from '../../components/ui/index.ts';
import { todayInIst } from '../../lib/dates.ts';
import { AdminFeeRemindPage } from '../../pages/admin/fees/admin-fee-remind-page.tsx';
import { AdminFeesPage } from '../../pages/admin/fees/admin-fees-page.tsx';
import { UpiSettingsCard } from '../../pages/admin/settings/upi-settings-card.tsx';
import { StudentFeesPage } from '../../pages/student/fees/student-fees-page.tsx';
import { StudentPayPage } from '../../pages/student/fees/student-pay-page.tsx';
import { StudentPortal } from '../../pages/student/student-portal.tsx';
import { makeSession, makeUser, mockApi, type ApiMock } from '../../test/api-mock.ts';
import { renderRoutes } from '../../test/render.tsx';
import { applySession, resetAuthStoreForTests } from '../auth/auth-store.ts';

// A stand-in for the Socket.io client. It connects to nothing: a test plays the
// server's part by calling `receive`.
const live = vi.hoisted(() => {
  type Handler = (...args: unknown[]) => void;
  class FakeSocket {
    readonly handlers = new Map<string, Handler[]>();
    on(event: string, handler: Handler): this {
      this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
      return this;
    }
    connect(): this {
      return this;
    }
    disconnect(): this {
      return this;
    }
    receive(event: string, ...args: unknown[]): void {
      for (const handler of this.handlers.get(event) ?? []) handler(...args);
    }
  }
  const sockets: FakeSocket[] = [];
  return {
    sockets,
    io: () => {
      const socket = new FakeSocket();
      sockets.push(socket);
      return socket;
    },
  };
});
vi.mock('socket.io-client', () => ({ io: live.io }));

let api: ApiMock;
const STAMP = '2026-12-01T03:30:00.000Z';
const DUE_ID = '64b0000000000000000000d1';
const PAID_DUE_ID = '64b0000000000000000000d2';
const PAYMENT_ID = '64b0000000000000000000e1';
const STUDENT_ID = '64b0000000000000000000a1';
const UPI_ID = 'studyshack@okhdfcbank';

function makePayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: PAYMENT_ID,
    feeDueId: DUE_ID,
    label: 'Monthly fee for December 2026',
    amount: 150000,
    mode: 'upi',
    transactionId: '412345678901',
    paidOn: '2026-12-04',
    screenshot: null,
    note: '',
    status: 'submitted',
    rejectReason: null,
    submittedAt: '2026-12-04T12:42:00.000Z',
    verifiedAt: null,
    receiptNo: null,
    receiptUrl: null,
    ...overrides,
  };
}

function makeDue(overrides: Partial<FeeDue> = {}): FeeDue {
  return {
    id: DUE_ID,
    feeType: 'monthly',
    period: '2026-12',
    label: 'Monthly fee for December 2026',
    amount: 150000,
    dueDate: '2026-12-10',
    message: 'Please pay by the tenth.',
    status: 'pending',
    overdue: false,
    upi: { id: UPI_ID, payeeName: 'The Study Shack', qr: null },
    createdAt: STAMP,
    paidAt: null,
    payment: null,
    ...overrides,
  };
}

function makeAdminDue(overrides: Partial<AdminFeeDue> = {}): AdminFeeDue {
  return {
    ...makeDue(),
    student: {
      id: STUDENT_ID,
      name: 'Meera Sharma',
      admissionNo: 'SS-2026-0001',
      branchName: 'Sector 17',
    },
    lastRemindedAt: null,
    cancelReason: null,
    ...overrides,
  };
}

function makeAdminPayment(overrides: Partial<AdminPayment> = {}): AdminPayment {
  return {
    ...makePayment(),
    student: {
      id: STUDENT_ID,
      name: 'Meera Sharma',
      admissionNo: 'SS-2026-0001',
      branchName: 'Sector 17',
    },
    due: { amount: 150000, dueDate: '2026-12-10', status: 'submitted' },
    verifiedByName: null,
    ...overrides,
  };
}

const VERIFIED = makePayment({
  status: 'verified',
  verifiedAt: '2026-12-05T05:00:00.000Z',
  receiptNo: 'SSR-2026-0001',
  receiptUrl: `/files/payments/${PAYMENT_ID}/receipt.pdf`,
});

const TOTALS: FeeDueTotals = {
  pending: { count: 1, amount: 150000 },
  submitted: { count: 0, amount: 0 },
  paid: { count: 1, amount: 200000 },
  cancelled: { count: 0, amount: 0 },
  overdue: { count: 0, amount: 0 },
};

const MY_DUE = `GET /me/fee-dues/${DUE_ID}`;
const SUBMIT = `POST /me/fee-dues/${DUE_ID}/payments`;
const ADMIN_DUES = 'GET /admin/fee-dues?page=1&limit=20';
const QUEUE = 'GET /admin/payments?page=1&limit=10&status=submitted';

function signInAs(role: UserRole): void {
  applySession(makeSession(makeUser({ role, name: role === 'admin' ? 'Asha Rao' : 'Meera' })));
}

beforeEach(() => {
  api = mockApi();
  live.sockets.length = 0;
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetAuthStoreForTests();
});

describe('the student’s fees', () => {
  function openPayPage() {
    signInAs('student');
    renderRoutes(
      [
        {
          path: '/student/fees/:id',
          element: (
            <>
              <StudentPayPage />
              <Toaster />
            </>
          ),
        },
      ],
      `/student/fees/${DUE_ID}`,
    );
    return userEvent.setup();
  }

  it('lists what is left to pay, in rupees, with the way to the pay screen', async () => {
    api.on('GET /me/fee-summary', {
      data: {
        toPay: { count: 1, amount: 150000 },
        overdue: 1,
        beingChecked: 0,
        nextDueDate: '2026-12-10',
      },
    });
    api.on('GET /me/fee-dues?status=open&page=1&limit=20', {
      data: [makeDue({ overdue: true })],
    });
    signInAs('student');
    renderRoutes([{ path: '/student/fees', element: <StudentFeesPage /> }], '/student/fees');

    const list = await screen.findByRole('list', { name: 'Fees to pay' });
    expect(within(list).getByText('Monthly fee for December 2026')).toBeInTheDocument();
    expect(within(list).getByText('₹1,500.00')).toBeInTheDocument();
    // The status is words, not a colour.
    expect(within(list).getByText('Overdue')).toBeInTheDocument();
    expect(within(list).getByRole('link', { name: /Pay now/ })).toHaveAttribute(
      'href',
      `/student/fees/${DUE_ID}`,
    );
    // The sums at the top, and the warning about the late fee.
    expect(await screen.findByText('₹1,500')).toBeInTheDocument();
    expect(screen.getByText('1 fee past the due date')).toBeInTheDocument();
  });

  it('shows how to pay, with a UPI app link that carries the amount', async () => {
    api.on(MY_DUE, { data: makeDue() });
    const user = openPayPage();

    expect(
      await screen.findByRole('heading', { name: 'Monthly fee for December 2026' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Please pay by the tenth.')).toBeInTheDocument();
    expect(screen.getByText(UPI_ID)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pay with a UPI app' })).toHaveAttribute(
      'href',
      `upi://pay?pa=${UPI_ID}&pn=The%20Study%20Shack&am=1500.00&cu=INR&tn=Monthly%20fee%20for%20December%202026`,
    );

    await user.click(screen.getByRole('button', { name: 'Copy UPI ID' }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(UPI_ID);

    // The timeline says where things stand in words.
    const progress = screen.getByRole('list', { name: 'Progress of this fee' });
    expect(within(progress).getByText('Done:')).toBeInTheDocument();
    expect(within(progress).getByText('Now:')).toBeInTheDocument();
    expect(within(progress).getByText('Not yet:')).toBeInTheDocument();
  });

  it('sends the transaction ID as a form, and then shows the payment being checked', async () => {
    // The due as the server holds it: to pay at first, being checked once reported.
    let due = makeDue();
    api.on(MY_DUE, () => ({ data: due }));
    api.on(SUBMIT, () => {
      due = makeDue({ status: 'submitted', payment: makePayment() });
      return { status: 201, data: due };
    });
    const user = openPayPage();

    // Typed with spaces, as UPI apps show it.
    await user.type(await screen.findByLabelText('Transaction ID'), '4123 4567 8901');
    await user.click(screen.getByRole('button', { name: 'I have paid ₹1,500.00' }));

    expect(
      await screen.findByRole('heading', { name: 'We are checking your payment' }),
    ).toBeInTheDocument();
    const form = api.callsTo(SUBMIT)[0]?.form;
    expect(form?.get('transactionId')).toBe('412345678901');
    expect(form?.get('paidOn')).toBe(todayInIst());
    expect(form?.get('screenshot')).toBeNull();
    // The form is gone: there is nothing more for the student to do.
    expect(screen.queryByLabelText('Transaction ID')).not.toBeInTheDocument();
  });

  it('refuses a transaction ID that is too short before asking the server', async () => {
    api.on(MY_DUE, { data: makeDue() });
    const user = openPayPage();

    await user.type(await screen.findByLabelText('Transaction ID'), '123');
    await user.click(screen.getByRole('button', { name: 'I have paid ₹1,500.00' }));

    expect(await screen.findByText(/8 to 35 letters and digits/)).toBeInTheDocument();
    expect(api.callsTo(SUBMIT)).toHaveLength(0);
  });

  it('puts a reused transaction ID under its field', async () => {
    api.on(MY_DUE, { data: makeDue() });
    api.on(SUBMIT, {
      status: 409,
      error: {
        code: 'TRANSACTION_ID_USED',
        message: 'This transaction ID has already been used.',
        fields: { transactionId: ['This transaction ID has already been used for a payment.'] },
      },
    });
    const user = openPayPage();

    await user.type(await screen.findByLabelText('Transaction ID'), '412345678901');
    await user.click(screen.getByRole('button', { name: 'I have paid ₹1,500.00' }));

    expect(
      await screen.findByText('This transaction ID has already been used for a payment.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Transaction ID')).toBeInvalid();
  });

  it('says why the last payment was not accepted, and lets the student try again', async () => {
    api.on(MY_DUE, {
      data: makeDue({
        payment: makePayment({ status: 'rejected', rejectReason: 'No such payment in my bank.' }),
      }),
    });
    openPayPage();

    expect(await screen.findByText('Your last payment was not accepted')).toBeInTheDocument();
    expect(screen.getAllByText(/No such payment in my bank\./).length).toBeGreaterThan(0);
    expect(screen.getByLabelText('Transaction ID')).toBeInTheDocument();
    expect(screen.getByText('Problem:')).toBeInTheDocument();
  });

  it('moves to “paid” when the teacher verifies, without a refresh', async () => {
    let due = makeDue({ status: 'submitted', payment: makePayment() });
    api.on(MY_DUE, () => ({ data: due }));
    api.on('GET /me/notifications/unread-count', { data: { unread: 0 } });
    signInAs('student');
    renderRoutes(
      [
        {
          path: '/student',
          element: <StudentPortal />,
          children: [{ path: 'fees/:id', element: <StudentPayPage /> }],
        },
      ],
      `/student/fees/${DUE_ID}`,
    );
    expect(
      await screen.findByRole('heading', { name: 'We are checking your payment' }),
    ).toBeInTheDocument();

    // The teacher verifies it. The server says so over the live connection.
    due = makeDue({ status: 'paid', paidAt: VERIFIED.verifiedAt, payment: VERIFIED });
    act(() => live.sockets.at(-1)?.receive('payment:updated', { dueId: DUE_ID, status: 'paid' }));

    expect(await screen.findByRole('heading', { name: 'Paid. Thank you!' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Download receipt SSR-2026-0001' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('Now:')).not.toBeInTheDocument();
  });
});

describe('the admin’s fees', () => {
  function openFees(path = '/admin/fees') {
    signInAs('admin');
    renderRoutes(
      [
        {
          path: '/admin/fees',
          element: (
            <>
              <AdminFeesPage />
              <Toaster />
            </>
          ),
        },
      ],
      path,
    );
    return userEvent.setup();
  }

  it('lists the fees with their sums, and reminds the ones chosen', async () => {
    const paid = makeAdminDue({
      id: PAID_DUE_ID,
      label: 'Exam fee',
      feeType: 'other',
      period: null,
      amount: 200000,
      status: 'paid',
      payment: { ...VERIFIED, feeDueId: PAID_DUE_ID },
    });
    api.on(ADMIN_DUES, { data: [makeAdminDue(), paid] });
    api.on('GET /admin/fee-dues/totals', { data: TOTALS });
    api.on('GET /admin/payments/count', { data: { submitted: 0 } });
    api.on('POST /admin/fee-dues/remind', { data: { reminded: 1, skipped: 0 } });
    const user = openFees();

    // The table and the phone cards both hold every row; look in the table.
    const table = await screen.findByRole('table');
    expect(within(table).getByText('₹1,500.00')).toBeInTheDocument();
    expect(within(table).getByText('To pay')).toBeInTheDocument();
    expect(within(table).getByText('Paid')).toBeInTheDocument();
    expect(await screen.findByText('₹2,000')).toBeInTheDocument();

    // Only a fee that is still to pay can be chosen.
    expect(
      within(table).getByRole('checkbox', {
        name: 'Choose Monthly fee for December 2026, Meera Sharma',
      }),
    ).toBeInTheDocument();
    expect(
      within(table).queryByRole('checkbox', { name: 'Choose Exam fee, Meera Sharma' }),
    ).not.toBeInTheDocument();

    await user.click(
      within(table).getByRole('checkbox', {
        name: 'Choose Monthly fee for December 2026, Meera Sharma',
      }),
    );
    const bar = await screen.findByRole('region', { name: 'Actions for the chosen fees' });
    expect(within(bar).getByText('1 fee chosen')).toBeInTheDocument();
    await user.click(within(bar).getByRole('button', { name: 'Remind unpaid' }));

    const dialog = await screen.findByRole('dialog', { name: 'Send a reminder about 1 fee?' });
    await user.click(within(dialog).getByRole('button', { name: 'Send reminder' }));

    expect(await screen.findByText('Reminded 1 student')).toBeInTheDocument();
    expect(api.callsTo('POST /admin/fee-dues/remind')[0]?.body).toEqual({
      dueIds: [DUE_ID],
      sendEmail: false,
    });
    // The rows are let go once the reminder is out.
    await waitFor(() =>
      expect(
        screen.queryByRole('region', { name: 'Actions for the chosen fees' }),
      ).not.toBeInTheDocument(),
    );
  });

  it('verifies a payment from the queue, after asking', async () => {
    api.on(QUEUE, { data: [makeAdminPayment()] });
    api.on('GET /admin/payments/count', { data: { submitted: 1 } });
    api.on(`POST /admin/payments/${PAYMENT_ID}/verify`, {
      data: makeAdminPayment({ ...VERIFIED, verifiedByName: 'Asha Rao' }),
    });
    const user = openFees('/admin/fees?tab=verify');

    const queue = await screen.findByRole('list', { name: 'Payments to check' });
    expect(within(queue).getByText('412345678901')).toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: 'To verify (1)' })).toBeInTheDocument();

    await user.click(within(queue).getByRole('button', { name: /^Verify/ }));
    // Nothing is sent until she confirms.
    expect(api.callsTo(`POST /admin/payments/${PAYMENT_ID}/verify`)).toHaveLength(0);
    const dialog = await screen.findByRole('dialog', {
      name: 'Verify ₹1,500.00 from Meera Sharma?',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Verify payment' }));

    expect(await screen.findByText('Payment verified: SSR-2026-0001')).toBeInTheDocument();
    expect(api.callsTo(`POST /admin/payments/${PAYMENT_ID}/verify`)).toHaveLength(1);
  });

  it('needs a reason before it turns a payment down', async () => {
    api.on(QUEUE, { data: [makeAdminPayment()] });
    api.on(`POST /admin/payments/${PAYMENT_ID}/reject`, {
      data: makeAdminPayment({ status: 'rejected', rejectReason: 'No such payment.' }),
    });
    const user = openFees('/admin/fees?tab=verify');

    const queue = await screen.findByRole('list', { name: 'Payments to check' });
    await user.click(within(queue).getByRole('button', { name: /^Do not accept/ }));
    const dialog = await screen.findByRole('dialog', { name: /Not accept Meera Sharma/ });

    await user.click(within(dialog).getByRole('button', { name: 'Do not accept' }));
    expect(await within(dialog).findByText('Use at least 3 characters.')).toBeInTheDocument();
    expect(api.callsTo(`POST /admin/payments/${PAYMENT_ID}/reject`)).toHaveLength(0);

    await user.type(within(dialog).getByLabelText('Reason'), 'No such payment.');
    await user.click(within(dialog).getByRole('button', { name: 'Do not accept' }));
    await waitFor(() =>
      expect(api.callsTo(`POST /admin/payments/${PAYMENT_ID}/reject`)[0]?.body).toEqual({
        reason: 'No such payment.',
      }),
    );
  });

  it('opens a fee from the list and records cash for it', async () => {
    api.on(ADMIN_DUES, { data: [makeAdminDue()] });
    api.on('GET /admin/fee-dues/totals', { data: TOTALS });
    api.on(`GET /admin/fee-dues/${DUE_ID}`, { data: makeAdminDue() });
    api.on(`POST /admin/fee-dues/${DUE_ID}/cash`, {
      status: 201,
      data: makeAdminDue({
        status: 'paid',
        payment: { ...VERIFIED, mode: 'cash', transactionId: null },
      }),
    });
    const user = openFees();

    const table = await screen.findByRole('table');
    await user.click(within(table).getByRole('button', { name: /^Open/ }));
    const drawer = await screen.findByRole('dialog', { name: 'Fee' });
    await user.click(within(drawer).getByRole('button', { name: 'Record cash' }));

    const dialog = await screen.findByRole('dialog', { name: 'Record ₹1,500.00 in cash?' });
    await user.type(within(dialog).getByLabelText('Note (optional)'), 'From her father');
    await user.click(within(dialog).getByRole('button', { name: 'Record cash' }));

    expect(await screen.findByText('Cash recorded: receipt SSR-2026-0001')).toBeInTheDocument();
    expect(api.callsTo(`POST /admin/fee-dues/${DUE_ID}/cash`)[0]?.body).toEqual({
      paidOn: todayInIst(),
      note: 'From her father',
    });
  });

  it('sends a fee reminder as a form, and says who was left out', async () => {
    api.on('POST /admin/notifications/preview', {
      data: { label: 'Everyone', count: 4, withEmail: 3 },
    });
    api.on('POST /admin/fee-reminders/preview', {
      data: {
        label: 'Everyone',
        students: 4,
        willCreate: 3,
        totalAmount: 450000,
        alreadyHaveDue: 1,
        zeroAmount: 0,
        withEmail: 2,
      },
    });
    api.on('POST /admin/fee-reminders', {
      status: 201,
      data: {
        notificationId: '64b0000000000000000000f1',
        title: 'Monthly fee for December 2026',
        created: 3,
        totalAmount: 450000,
        skipped: [
          {
            studentId: STUDENT_ID,
            name: 'Meera Sharma',
            admissionNo: 'SS-2026-0001',
            reason: 'has_due',
          },
        ],
      },
    });
    signInAs('admin');
    renderRoutes(
      [{ path: '/admin/fees/remind', element: <AdminFeeRemindPage /> }],
      '/admin/fees/remind',
    );
    const user = userEvent.setup();

    // The live preview, worked out by the server.
    expect(await screen.findByText('3 fees')).toBeInTheDocument();
    expect(screen.getByText(/1 student already has a fee for this month/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Review and send' }));
    const dialog = await screen.findByRole('dialog', { name: 'Send this fee reminder?' });
    expect(await within(dialog).findByText('Everyone (3 fees)')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Send now' }));

    expect(
      await screen.findByRole('heading', { name: '3 fees created, ₹4,500.00 in all' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Already has a fee for this month')).toBeInTheDocument();

    const form = api.callsTo('POST /admin/fee-reminders')[0]?.form;
    const sent = form?.get('payload');
    const payload = JSON.parse(typeof sent === 'string' ? sent : '{}') as Record<string, unknown>;
    expect(payload).toMatchObject({
      feeType: 'monthly',
      period: todayInIst().slice(0, 7),
      amountMode: 'assigned',
      audience: { type: 'all' },
      sendEmail: false,
    });
    // No QR picture was chosen, so the one in Settings is used.
    expect(form?.get('qr')).toBeNull();
  });

  it('asks for the name and the amount of a fee that is not monthly', async () => {
    api.on('POST /admin/notifications/preview', {
      data: { label: 'Everyone', count: 4, withEmail: 3 },
    });
    signInAs('admin');
    renderRoutes(
      [{ path: '/admin/fees/remind', element: <AdminFeeRemindPage /> }],
      '/admin/fees/remind',
    );
    const user = userEvent.setup();

    await user.click(await screen.findByRole('radio', { name: 'Another fee' }));
    await user.click(screen.getByRole('button', { name: 'Review and send' }));

    expect(await screen.findByText(/Say what the fee is for/)).toBeInTheDocument();
    expect(screen.getByText('Enter the amount.')).toBeInTheDocument();
    expect(api.callsTo('POST /admin/fee-reminders')).toHaveLength(0);
  });

  it('saves the UPI details, and warns while there are none', async () => {
    api.on('GET /admin/settings/upi', {
      data: { id: null, payeeName: 'The Study Shack', qr: null },
    });
    api.on('PUT /admin/settings/upi', {
      data: { id: UPI_ID, payeeName: 'The Study Shack', qr: null },
    });
    signInAs('admin');
    renderRoutes(
      [
        {
          path: '/admin/settings',
          element: (
            <>
              <UpiSettingsCard />
              <Toaster />
            </>
          ),
        },
      ],
      '/admin/settings',
    );
    const user = userEvent.setup();

    expect(await screen.findByText('Students have nothing to pay with yet')).toBeInTheDocument();
    await user.type(screen.getByLabelText('UPI ID'), 'not a upi id');
    await user.click(screen.getByRole('button', { name: 'Save UPI details' }));
    expect(await screen.findByText('Enter a UPI ID like name@bank.')).toBeInTheDocument();
    expect(api.callsTo('PUT /admin/settings/upi')).toHaveLength(0);

    await user.clear(screen.getByLabelText('UPI ID'));
    await user.type(screen.getByLabelText('UPI ID'), UPI_ID);
    await user.click(screen.getByRole('button', { name: 'Save UPI details' }));

    expect(await screen.findByText('UPI details saved')).toBeInTheDocument();
    expect(api.callsTo('PUT /admin/settings/upi')[0]?.body).toEqual({
      id: UPI_ID,
      payeeName: 'The Study Shack',
    });
    await waitFor(() =>
      expect(screen.queryByText('Students have nothing to pay with yet')).not.toBeInTheDocument(),
    );
  });
});
