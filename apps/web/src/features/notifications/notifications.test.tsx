import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  InboxItem,
  NotificationRecipient,
  SentNotification,
  UserRole,
} from '@study-shack/shared';
import { Toaster } from '../../components/ui/index.ts';
import { AdminComposePage } from '../../pages/admin/notifications/admin-compose-page.tsx';
import { AdminNotificationPage } from '../../pages/admin/notifications/admin-notification-page.tsx';
import { AdminNotificationsPage } from '../../pages/admin/notifications/admin-notifications-page.tsx';
import { AdminPortal } from '../../pages/admin/admin-portal.tsx';
import { StudentNotificationsPage } from '../../pages/student/student-notifications-page.tsx';
import { StudentPortal } from '../../pages/student/student-portal.tsx';
import { makeSession, makeUser, mockApi, type ApiMock } from '../../test/api-mock.ts';
import { renderRoutes } from '../../test/render.tsx';
import { applySession, resetAuthStoreForTests } from '../auth/auth-store.ts';

// A stand-in for the Socket.io client. It connects to nothing: a test plays the
// server's part by calling `receive`.
const live = vi.hoisted(() => {
  type Handler = (...args: unknown[]) => void;
  interface Options {
    auth: (send: (data: { token: string }) => void) => void;
  }
  class FakeSocket {
    readonly handlers = new Map<string, Handler[]>();
    connects = 0;
    closed = false;
    constructor(readonly options: Options) {}
    on(event: string, handler: Handler): this {
      this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
      return this;
    }
    connect(): this {
      this.connects += 1;
      return this;
    }
    disconnect(): this {
      this.closed = true;
      return this;
    }
    receive(event: string, ...args: unknown[]): void {
      for (const handler of this.handlers.get(event) ?? []) handler(...args);
    }
    // The token this connection would present to the server right now.
    token(): string {
      let token = '';
      this.options.auth((data) => {
        token = data.token;
      });
      return token;
    }
  }
  const sockets: FakeSocket[] = [];
  return {
    sockets,
    io: (options: Options) => {
      const socket = new FakeSocket(options);
      sockets.push(socket);
      return socket;
    },
  };
});
vi.mock('socket.io-client', () => ({ io: live.io }));

let api: ApiMock;
const STAMP = '2026-12-07T09:00:00.000Z';
const COURSE_ID = '64b0000000000000000000c1';
const SENT_ID = '64b0000000000000000000f1';

function makeItem(overrides: Partial<InboxItem> = {}): InboxItem {
  return {
    id: '64b000000000000000000101',
    notificationId: SENT_ID,
    kind: 'announcement',
    event: null,
    title: 'Holiday on Friday',
    body: 'The academy is closed on Friday.\nClasses are back on Saturday.',
    images: [],
    link: null,
    createdAt: STAMP,
    readAt: null,
    ...overrides,
  };
}

function makeSent(overrides: Partial<SentNotification> = {}): SentNotification {
  return {
    id: SENT_ID,
    kind: 'announcement',
    title: 'Holiday on Friday',
    body: 'The academy is closed on Friday.',
    images: [],
    link: null,
    audience: { type: 'course', label: 'CBSE-8-Mathematics' },
    sendEmail: true,
    recipientCount: 3,
    readCount: 1,
    createdAt: STAMP,
    ...overrides,
  };
}

function makeRecipient(overrides: Partial<NotificationRecipient> = {}): NotificationRecipient {
  return {
    id: '64b000000000000000000201',
    studentId: '64b0000000000000000000a1',
    name: 'Asha Verma',
    admissionNo: 'SS-2026-0001',
    readAt: STAMP,
    emailStatus: 'sent',
    ...overrides,
  };
}

const NEWER = makeItem();
const OLDER = makeItem({
  id: '64b000000000000000000102',
  event: 'appointment.confirmed',
  kind: 'system',
  title: 'Appointment confirmed',
  body: 'Your meeting on 12 Dec 2026, 4:30 pm at Sector 17 is confirmed.',
  link: '/student/appointments',
});
const READ = makeItem({
  id: '64b000000000000000000103',
  title: 'Welcome to The Study Shack',
  body: 'Your registration is approved.',
  readAt: STAMP,
});

const DRAWER = 'GET /me/notifications?page=1&limit=8';
const PAGE = 'GET /me/notifications?page=1&limit=20';
const UNREAD_PAGE = 'GET /me/notifications?page=1&limit=20&unread=true';
const COUNT = 'GET /me/notifications/unread-count';

function signInAs(role: UserRole): void {
  applySession(makeSession(makeUser({ role, name: role === 'admin' ? 'Asha Rao' : 'Meera' })));
}

beforeEach(() => {
  api = mockApi();
  // The "This device" card on both Notifications pages asks for this. Its own tests
  // are in features/push/push.test.tsx.
  api.on('GET /push/key', { data: { publicKey: null } });
  live.sockets.length = 0;
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetAuthStoreForTests();
});

// The whole student portal, with the toasts, at one of its pages.
function openStudentPortal(path = '/student') {
  signInAs('student');
  renderRoutes(
    [
      {
        path: '/student',
        element: (
          <>
            <StudentPortal />
            <Toaster />
          </>
        ),
        children: [
          { index: true, element: <p>the dashboard</p> },
          { path: 'notifications', element: <StudentNotificationsPage /> },
          { path: 'appointments', element: <p>the appointments page</p> },
        ],
      },
      { path: '/sign-in', element: <p>the sign-in page</p> },
    ],
    path,
  );
  return userEvent.setup();
}

const socket = () => {
  const latest = live.sockets.at(-1);
  if (!latest) throw new Error('No live connection was opened.');
  return latest;
};

const bell = (name: string) => screen.findByRole('button', { name });

describe('the bell', () => {
  it('counts unread notifications, and a new one arrives without a page refresh', async () => {
    api.on(COUNT, { data: { unread: 2 } });
    openStudentPortal();
    expect(await bell('Notifications, 2 unread')).toBeInTheDocument();
    expect(api.callsTo(COUNT)).toHaveLength(1);

    act(() =>
      socket().receive(
        'notification:new',
        makeItem({ id: '64b000000000000000000109', title: 'Test on Monday' }),
      ),
    );

    expect(await bell('Notifications, 3 unread')).toBeInTheDocument();
    // The news is also shown as a toast.
    expect(await screen.findByText('Test on Monday')).toBeInTheDocument();
    // The number came down the live connection; nothing was asked for again.
    expect(api.callsTo(COUNT)).toHaveLength(1);
  });

  it('follows the count the server sends, such as after reading on another device', async () => {
    api.on(COUNT, { data: { unread: 4 } });
    openStudentPortal();
    expect(await bell('Notifications, 4 unread')).toBeInTheDocument();

    act(() => socket().receive('counts:update', { unread: 0 }));
    expect(await bell('Notifications, none unread')).toBeInTheDocument();
  });

  it('opens the latest notifications, and marks one as read at once', async () => {
    api.on(COUNT, { data: { unread: 2 } });
    api.on(DRAWER, { data: [NEWER, OLDER, READ], meta: { page: 1, limit: 8, total: 11 } });
    api.on(`POST /me/notifications/${NEWER.id}/read`, { data: { ...NEWER, readAt: STAMP } });
    const user = openStudentPortal();

    // Nothing is fetched for the drawer until it is opened.
    await bell('Notifications, 2 unread');
    expect(api.callsTo(DRAWER)).toHaveLength(0);
    await user.click(await bell('Notifications, 2 unread'));

    const drawer = await screen.findByRole('dialog', { name: 'Notifications' });
    const first = await within(drawer).findByRole('article', { name: 'Holiday on Friday (new)' });
    expect(
      within(drawer).getByRole('article', { name: 'Appointment confirmed (new)' }),
    ).toBeInTheDocument();
    // A read one carries no "new" marker.
    expect(
      within(drawer).getByRole('article', { name: 'Welcome to The Study Shack' }),
    ).toBeInTheDocument();
    expect(
      within(drawer).getByRole('link', { name: 'See all notifications (8 more)' }),
    ).toHaveAttribute('href', '/student/notifications');

    await user.click(within(first).getByRole('button', { name: 'Mark as read' }));
    expect(await bell('Notifications, 1 unread')).toBeInTheDocument();
    expect(within(drawer).getByRole('article', { name: 'Holiday on Friday' })).toBeInTheDocument();
    expect(api.callsTo(`POST /me/notifications/${NEWER.id}/read`)).toHaveLength(1);
  });

  it('follows a notification’s link, marks it read and closes the drawer', async () => {
    api.on(COUNT, { data: { unread: 1 } });
    api.on(DRAWER, { data: [OLDER] });
    api.on(`POST /me/notifications/${OLDER.id}/read`, { data: { ...OLDER, readAt: STAMP } });
    const user = openStudentPortal();
    await user.click(await bell('Notifications, 1 unread'));

    const drawer = await screen.findByRole('dialog', { name: 'Notifications' });
    await user.click(await within(drawer).findByRole('link', { name: 'Open' }));

    expect(await screen.findByText('the appointments page')).toBeInTheDocument();
    await waitFor(() =>
      expect(api.callsTo(`POST /me/notifications/${OLDER.id}/read`)).toHaveLength(1),
    );
    expect(screen.queryByRole('dialog', { name: 'Notifications' })).not.toBeInTheDocument();
  });

  it('puts the count back if marking as read fails', async () => {
    let unread = 1;
    api.on(COUNT, () => ({ data: { unread } }));
    api.on(DRAWER, { data: [NEWER] });
    api.on(`POST /me/notifications/${NEWER.id}/read`, {
      status: 500,
      error: { code: 'INTERNAL', message: 'Something went wrong.' },
    });
    const user = openStudentPortal();
    await user.click(await bell('Notifications, 1 unread'));
    const drawer = await screen.findByRole('dialog', { name: 'Notifications' });

    await user.click(await within(drawer).findByRole('button', { name: 'Mark as read' }));
    // The server's own numbers are fetched again, and they still say one unread.
    unread = 1;
    await waitFor(() => expect(api.callsTo(COUNT).length).toBeGreaterThan(1));
    expect(await bell('Notifications, 1 unread')).toBeInTheDocument();
  });
});

describe('the live connection', () => {
  it('carries the login, and is closed when the portal is left', async () => {
    api.on(COUNT, { data: { unread: 0 } });
    signInAs('student');
    const view = renderRoutes(
      [
        {
          path: '/student',
          element: <StudentPortal />,
          children: [{ index: true, element: <p>home</p> }],
        },
      ],
      '/student',
    );
    await screen.findByText('home');

    expect(live.sockets).toHaveLength(1);
    expect(socket().token()).toBe('token-1');
    view.unmount();
    expect(socket().closed).toBe(true);
  });

  it('gets a new token and connects again when the server closes it', async () => {
    api.on(COUNT, { data: { unread: 0 } });
    api.on('POST /auth/refresh', {
      data: makeSession(makeUser({ role: 'student' }), 'token-2'),
    });
    openStudentPortal();
    await bell('Notifications, none unread');

    // The token ran out: the server ends the connection.
    act(() => socket().receive('disconnect', 'io server disconnect'));
    await waitFor(() => expect(socket().connects).toBe(1));
    expect(api.callsTo('POST /auth/refresh')).toHaveLength(1);
    expect(socket().token()).toBe('token-2');

    // A dropped network is retried by the library itself: no new token is asked for.
    act(() => socket().receive('disconnect', 'transport close'));
    expect(api.callsTo('POST /auth/refresh')).toHaveLength(1);
  });

  it('keeps the admin’s menu counts in step', async () => {
    api.on(COUNT, { data: { unread: 0 } });
    signInAs('admin');
    renderRoutes(
      [
        {
          path: '/admin',
          element: <AdminPortal />,
          children: [{ index: true, element: <p>home</p> }],
        },
      ],
      '/admin',
    );
    await screen.findByText('home');
    // The sidebar. (The phone's tab bar is a second "Portal" navigation.)
    const menu = screen.getAllByRole('navigation', { name: 'Portal' })[0]!;
    const entry = (label: string): HTMLElement =>
      within(menu).getByRole('link', { name: new RegExp(`^${label}`) });
    expect(entry('Registrations')).toHaveTextContent(/^Registrations$/);

    act(() =>
      socket().receive('counts:update', {
        queues: { registrations: 2, appointments: 1, messages: 0, payments: 0 },
      }),
    );
    await waitFor(() => expect(entry('Registrations')).toHaveTextContent(/^Registrations ?2 new$/));
    expect(entry('Appointments')).toHaveTextContent(/^Appointments ?1 new$/);
    expect(entry('Messages')).toHaveTextContent(/^Messages$/);
  });
});

describe('the notifications page', () => {
  function openPage() {
    signInAs('student');
    renderRoutes(
      [{ path: '/student/notifications', element: <StudentNotificationsPage /> }],
      '/student/notifications',
    );
    return userEvent.setup();
  }

  it('lists read and unread, and can show only the unread ones', async () => {
    api.on(COUNT, { data: { unread: 2 } });
    api.on(PAGE, { data: [NEWER, OLDER, READ] });
    api.on(UNREAD_PAGE, { data: [NEWER, OLDER] });
    const user = openPage();

    const list = await screen.findByRole('list', { name: 'Notifications' });
    expect(within(list).getAllByRole('article')).toHaveLength(3);
    // The whole text is shown, with its line break.
    expect(within(list).getByText(/Classes are back on Saturday\./)).toBeInTheDocument();
    expect(screen.getByText('2 unread')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Unread' }));
    await waitFor(() => expect(api.callsTo(UNREAD_PAGE)).toHaveLength(1));
    await waitFor(() =>
      expect(
        within(screen.getByRole('list', { name: 'Notifications' })).getAllByRole('article'),
      ).toHaveLength(2),
    );
  });

  it('marks everything as read in one step', async () => {
    // The pretend server remembers that everything was read.
    let allRead = false;
    const read = (item: InboxItem): InboxItem => ({ ...item, readAt: item.readAt ?? STAMP });
    api.on(COUNT, () => ({ data: { unread: allRead ? 0 : 2 } }));
    api.on(PAGE, () => ({ data: allRead ? [NEWER, OLDER, READ].map(read) : [NEWER, OLDER, READ] }));
    api.on('POST /me/notifications/read-all', () => {
      allRead = true;
      return { data: { unread: 0 } };
    });
    const user = openPage();
    await screen.findByRole('article', { name: 'Holiday on Friday (new)' });

    await user.click(screen.getByRole('button', { name: 'Mark all as read' }));

    expect(await screen.findByText('Nothing unread')).toBeInTheDocument();
    expect(screen.getByRole('article', { name: 'Holiday on Friday' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Mark as read' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mark all as read' })).toBeDisabled();
    expect(api.callsTo('POST /me/notifications/read-all')).toHaveLength(1);
  });

  it('says so when there is nothing, and when the list cannot load', async () => {
    api.on(COUNT, { data: { unread: 0 } });
    api.on(PAGE, { data: [] });
    openPage();
    expect(await screen.findByText('No notifications yet')).toBeInTheDocument();
  });

  it('offers to try again when the list cannot load', async () => {
    api.on(COUNT, { data: { unread: 0 } });
    api.on(PAGE, { status: 500, error: { code: 'INTERNAL', message: 'Something went wrong.' } });
    openPage();
    expect(await screen.findByText('The notifications could not be loaded')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });

  it('remembers on this device whether to play a sound', async () => {
    api.on(COUNT, { data: { unread: 0 } });
    api.on(PAGE, { data: [] });
    const user = openPage();
    const sound = await screen.findByRole('switch', { name: /Play a soft sound/ });
    expect(sound).not.toBeChecked();

    await user.click(sound);
    expect(sound).toBeChecked();
    expect(window.localStorage.getItem('study-shack:notification-sound')).toBe('1');
  });
});

describe('writing a message', () => {
  const PREVIEW = 'POST /admin/notifications/preview';
  const COURSES = 'GET /admin/courses?status=active&page=1&limit=100';

  function openCompose() {
    signInAs('admin');
    api.on('GET /admin/branches?page=1&limit=100', { data: [] });
    api.on(COURSES, {
      data: [
        {
          id: COURSE_ID,
          name: 'CBSE-8-Mathematics',
          board: 'CBSE',
          classLevel: '8',
          subject: 'Mathematics',
        },
      ],
    });
    renderRoutes(
      [
        { path: '/admin/notifications/new', element: <AdminComposePage /> },
        { path: '/admin/notifications/:id', element: <p>the sent message page</p> },
        { path: '/admin/notifications', element: <p>the notifications page</p> },
      ],
      '/admin/notifications/new',
    );
    return userEvent.setup({ delay: null });
  }

  it('counts who a choice reaches, and sends only after a confirmation', async () => {
    api.on(PREVIEW, ({ body }) => {
      const audience = (body as { audience: { type: string } }).audience;
      return audience.type === 'all'
        ? { data: { count: 40, withEmail: 38, label: 'Everyone' } }
        : { data: { count: 2, withEmail: 1, label: 'CBSE-8-Mathematics' } };
    });
    api.on('POST /admin/notifications', { status: 201, data: makeSent({ recipientCount: 2 }) });
    const user = openCompose();

    // "Everyone" is chosen to begin with, and counted.
    expect(await screen.findByText('40 students')).toBeInTheDocument();
    expect(screen.getByText('38 of them can also be reached by email.')).toBeInTheDocument();

    // A course is not counted until one is picked.
    await user.click(screen.getByRole('radio', { name: 'A course' }));
    expect(
      screen.getByText('Finish the choice above to see how many students it reaches.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('combobox', { name: 'Course' }));
    await user.click(await screen.findByRole('option', { name: 'CBSE-8-Mathematics' }));
    expect(await screen.findByText('2 students')).toBeInTheDocument();
    expect(api.callsTo(PREVIEW).at(-1)?.body).toEqual({
      audience: { type: 'course', courseId: COURSE_ID },
    });

    await user.type(screen.getByLabelText('Title'), 'Holiday on Friday');
    await user.type(screen.getByLabelText('Message'), 'The academy is closed on Friday.');
    await user.click(screen.getByRole('switch', { name: /Also send it by email/ }));
    await user.click(screen.getByRole('button', { name: 'Review and send' }));

    // Nothing has gone yet: the teacher sees what will be sent, and to how many.
    const dialog = await screen.findByRole('dialog', { name: 'Send this message?' });
    expect(api.callsTo('POST /admin/notifications')).toHaveLength(0);
    expect(within(dialog).getByText('CBSE-8-Mathematics (2 students)')).toBeInTheDocument();
    expect(within(dialog).getByText('Also emailed to 1 family')).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Send now' }));
    expect(await screen.findByText('the sent message page')).toBeInTheDocument();

    const form = api.callsTo('POST /admin/notifications')[0]?.form;
    const payload = form?.get('payload');
    expect(JSON.parse(typeof payload === 'string' ? payload : '{}')).toEqual({
      title: 'Holiday on Friday',
      body: 'The academy is closed on Friday.',
      sendEmail: true,
      audience: { type: 'course', courseId: COURSE_ID },
    });
    expect(form?.getAll('images')).toEqual([]);
  });

  it('will not go on without a title, a message and a finished choice', async () => {
    api.on(PREVIEW, { data: { count: 40, withEmail: 38, label: 'Everyone' } });
    const user = openCompose();
    await screen.findByText('40 students');

    await user.click(screen.getByRole('radio', { name: 'A class' }));
    await user.click(screen.getByRole('button', { name: 'Review and send' }));
    expect(await screen.findByText('The message was not sent')).toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toBeInvalid();
    expect(screen.getByLabelText('Message')).toBeInvalid();
    expect(screen.queryByRole('dialog', { name: 'Send this message?' })).not.toBeInTheDocument();

    await user.type(screen.getByLabelText('Title'), 'Holiday on Friday');
    await user.type(screen.getByLabelText('Message'), 'The academy is closed on Friday.');
    await user.click(screen.getByRole('button', { name: 'Review and send' }));
    expect(await screen.findByText('Finish choosing who the message is for.')).toBeInTheDocument();
    expect(api.callsTo('POST /admin/notifications')).toHaveLength(0);
  });

  it('warns when a choice holds nobody, and will not send to nobody', async () => {
    api.on(PREVIEW, { data: { count: 0, withEmail: 0, label: 'Everyone' } });
    const user = openCompose();
    expect(await screen.findByText('Nobody would get this')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Title'), 'Holiday on Friday');
    await user.type(screen.getByLabelText('Message'), 'The academy is closed on Friday.');
    await user.click(screen.getByRole('button', { name: 'Review and send' }));
    const dialog = await screen.findByRole('dialog', { name: 'Send this message?' });
    expect(within(dialog).getByRole('button', { name: 'Send now' })).toBeDisabled();
  });

  it('finds students by name, and sends to the ones chosen', async () => {
    api.on(PREVIEW, { data: { count: 1, withEmail: 1, label: 'Asha Verma' } });
    api.on('GET /admin/students?status=active&limit=8&q=asha', {
      data: [
        {
          id: '64b0000000000000000000a1',
          name: 'Asha Verma',
          admissionNo: 'SS-2026-0001',
          board: 'CBSE',
          classLevel: '8',
        },
      ],
    });
    const user = openCompose();

    await user.click(await screen.findByRole('radio', { name: 'Chosen students' }));
    await user.type(screen.getByLabelText('Find a student'), 'asha');
    const matches = await screen.findByRole('list', { name: 'Matching students' });
    await user.click(within(matches).getByRole('button', { name: /Asha Verma/ }));

    expect(
      within(screen.getByRole('list', { name: 'Chosen students' })).getByText('Asha Verma'),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(api.callsTo(PREVIEW).at(-1)?.body).toEqual({
        audience: { type: 'student', studentId: '64b0000000000000000000a1' },
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Remove Asha Verma' }));
    expect(screen.queryByRole('list', { name: 'Chosen students' })).not.toBeInTheDocument();
  });

  it('refuses a photo that is too large before anything is sent', async () => {
    api.on(PREVIEW, { data: { count: 40, withEmail: 38, label: 'Everyone' } });
    const user = openCompose();
    await screen.findByText('40 students');

    const picker = document.querySelector<HTMLInputElement>('input[type="file"]')!;
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'board.jpg', {
      type: 'image/jpeg',
    });
    await user.upload(picker, big);
    expect(
      await screen.findByText('“board.jpg” is larger than 5 MB. Choose a smaller photo.'),
    ).toBeInTheDocument();

    await user.upload(picker, new File(['x'], 'notes.jpg', { type: 'image/jpeg' }));
    expect(
      within(screen.getByRole('list', { name: 'Chosen photos' })).getByText('notes.jpg'),
    ).toBeInTheDocument();
  });
});

describe('the sent history', () => {
  const RECIPIENTS = `GET /admin/notifications/${SENT_ID}/recipients?page=1&limit=20`;

  it('lists what was sent, with how many have read each', async () => {
    signInAs('admin');
    api.on(COUNT, { data: { unread: 0 } });
    api.on('GET /admin/notifications?page=1&limit=20', { data: [makeSent()] });
    renderRoutes(
      [{ path: '/admin/notifications', element: <AdminNotificationsPage /> }],
      '/admin/notifications?tab=sent',
    );

    const table = await screen.findByRole('table');
    expect(await within(table).findByRole('link', { name: 'Holiday on Friday' })).toHaveAttribute(
      'href',
      `/admin/notifications/${SENT_ID}`,
    );
    expect(within(table).getByText('CBSE-8-Mathematics')).toBeInTheDocument();
    expect(within(table).getByText('1 of 3')).toBeInTheDocument();
    expect(within(table).getByText('Also by email')).toBeInTheDocument();
  });

  it('shows one message with who has read it, and who has not', async () => {
    signInAs('admin');
    api.on(`GET /admin/notifications/${SENT_ID}`, { data: makeSent() });
    api.on(RECIPIENTS, {
      data: [
        makeRecipient(),
        makeRecipient({
          id: '64b000000000000000000202',
          name: 'Bela Singh',
          admissionNo: 'SS-2026-0002',
          readAt: null,
          emailStatus: 'failed',
        }),
        makeRecipient({
          id: '64b000000000000000000203',
          name: 'Chitra Rao',
          readAt: null,
          emailStatus: 'none',
        }),
      ],
    });
    api.on(`${RECIPIENTS}&read=unread`, {
      data: [makeRecipient({ id: '64b000000000000000000202', name: 'Bela Singh', readAt: null })],
    });
    renderRoutes(
      [{ path: '/admin/notifications/:id', element: <AdminNotificationPage /> }],
      `/admin/notifications/${SENT_ID}`,
    );
    const user = userEvent.setup();

    expect(await screen.findByRole('heading', { name: 'Holiday on Friday' })).toBeInTheDocument();
    expect(screen.getByText('1 of 3')).toBeInTheDocument();

    const table = await screen.findByRole('table');
    const asha = (await within(table).findByRole('link', { name: 'Asha Verma' })).closest('tr')!;
    expect(within(asha).getByText(/^Read /)).toBeInTheDocument();
    expect(within(asha).getByText('Email sent')).toBeInTheDocument();
    const bela = within(table).getByRole('link', { name: 'Bela Singh' }).closest('tr')!;
    expect(within(bela).getByText('Not read yet')).toBeInTheDocument();
    expect(within(bela).getByText('Email failed')).toBeInTheDocument();
    const chitra = within(table).getByRole('link', { name: 'Chitra Rao' }).closest('tr')!;
    expect(within(chitra).getByText('No email address')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Not read yet' }));
    await waitFor(() => expect(api.callsTo(`${RECIPIENTS}&read=unread`)).toHaveLength(1));
    await waitFor(() =>
      expect(
        within(screen.getByRole('table')).queryByRole('link', { name: 'Asha Verma' }),
      ).toBeNull(),
    );
  });

  it('says so when the message does not exist', async () => {
    signInAs('admin');
    api.on(`GET /admin/notifications/${SENT_ID}`, {
      status: 404,
      error: { code: 'NOTIFICATION_NOT_FOUND', message: 'This notification was not found.' },
    });
    renderRoutes(
      [{ path: '/admin/notifications/:id', element: <AdminNotificationPage /> }],
      `/admin/notifications/${SENT_ID}`,
    );
    expect(await screen.findByText('This message was not found')).toBeInTheDocument();
  });
});
