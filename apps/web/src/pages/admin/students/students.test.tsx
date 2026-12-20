import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminCourse, AdminStudent, AdminStudentRow, Enrollment } from '@study-shack/shared';
import { applySession, resetAuthStoreForTests } from '../../../features/auth/auth-store.ts';
import { makeSession, mockApi, type ApiMock } from '../../../test/api-mock.ts';
import { makeBranch, renderRoutes } from '../../../test/render.tsx';
import { AdminRegistrationsPage } from './admin-registrations-page.tsx';
import { AdminStudentFormPage } from './admin-student-form-page.tsx';
import { AdminStudentPage } from './admin-student-page.tsx';
import { AdminStudentsPage } from './admin-students-page.tsx';

let api: ApiMock;
type User = ReturnType<typeof userEvent.setup>;

// Filling a whole student form takes longer than the usual five seconds.
const LONG = 30_000;

const STUDENT_ID = '64b0000000000000000000a1';
const MATHS_ID = '64b0000000000000000000c1';
const SCIENCE_ID = '64b0000000000000000000c2';
const STAMP = '2026-12-07T09:00:00.000Z';

const sector17 = { ...makeBranch({ name: 'Sector 17' }), isActive: true };
const phase7 = {
  ...makeBranch({ id: '64b000000000000000000002', name: 'Phase 7', city: 'Mohali' }),
  isActive: true,
};

function makeCourse(overrides: Partial<AdminCourse> = {}): AdminCourse {
  return {
    id: MATHS_ID,
    name: 'CBSE-8-Mathematics',
    board: 'CBSE',
    classLevel: '8',
    subject: 'Mathematics',
    description: '',
    branches: [{ id: sector17.id, name: 'Sector 17', city: 'Chandigarh', isActive: true }],
    status: 'active',
    materialCount: 0,
    createdAt: STAMP,
    updatedAt: STAMP,
    ...overrides,
  };
}

const maths = makeCourse();
// Taught at the other branch only.
const science = makeCourse({
  id: SCIENCE_ID,
  name: 'CBSE-8-Science',
  subject: 'Science',
  branches: [{ id: phase7.id, name: 'Phase 7', city: 'Mohali', isActive: true }],
});

function makeEnrollment(overrides: Partial<Enrollment> = {}): Enrollment {
  return {
    id: '64b0000000000000000000e1',
    courseId: MATHS_ID,
    courseName: 'CBSE-8-Mathematics',
    monthlyFee: 150000,
    startDate: '2026-12-07',
    endDate: null,
    isActive: true,
    ...overrides,
  };
}

function makeStudent(overrides: Partial<AdminStudent> = {}): AdminStudent {
  return {
    id: STUDENT_ID,
    username: 'meera.s',
    name: 'Meera Sharma',
    status: 'active',
    admissionNo: 'SS-2026-0001',
    branch: { id: sector17.id, name: 'Sector 17', city: 'Chandigarh' },
    board: 'CBSE',
    classLevel: '8',
    school: 'St. Anne’s Convent School',
    dateOfBirth: '2012-02-21',
    subjects: '',
    phone: null,
    email: null,
    parent: {
      name: 'Anita Sharma',
      relation: 'mother',
      phone: '9876543210',
      email: 'anita@example.com',
    },
    address: {
      line1: '12 Model Town',
      area: 'Sector 17',
      city: 'Chandigarh',
      state: 'Chandigarh',
      pincode: '160017',
    },
    photo: null,
    enrollments: [],
    monthlyTotal: 0,
    rejectReason: null,
    mustChangePassword: false,
    registeredAt: STAMP,
    approvedAt: STAMP,
    lastLoginAt: null,
    ...overrides,
  };
}

const pending = (overrides: Partial<AdminStudent> = {}): AdminStudent =>
  makeStudent({ status: 'pending', admissionNo: null, approvedAt: null, ...overrides });

function makeRow(overrides: Partial<AdminStudentRow> = {}): AdminStudentRow {
  return {
    id: STUDENT_ID,
    username: 'meera.s',
    name: 'Meera Sharma',
    status: 'active',
    admissionNo: 'SS-2026-0001',
    branch: { id: sector17.id, name: 'Sector 17', city: 'Chandigarh' },
    board: 'CBSE',
    classLevel: '8',
    parent: { name: 'Anita Sharma', phone: '9876543210' },
    courseCount: 1,
    monthlyTotal: 150000,
    registeredAt: STAMP,
    ...overrides,
  };
}

const STUDENT = `/admin/students/${STUDENT_ID}`;
const COURSES = 'GET /admin/courses?status=active&page=1&limit=100';
const BRANCHES = 'GET /admin/branches?page=1&limit=100';

beforeEach(() => {
  api = mockApi();
  applySession(makeSession());
  api.on(BRANCHES, { data: [sector17, phase7] });
  api.on(COURSES, { data: [science, maths] });
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetAuthStoreForTests();
});

function openStudent(student: AdminStudent): User {
  api.on(`GET ${STUDENT}`, { data: student });
  renderRoutes([{ path: '/admin/students/:id', element: <AdminStudentPage /> }], STUDENT);
  return userEvent.setup({ delay: null });
}

// A Select: press it, then press the choice.
async function choose(user: User, label: RegExp, option: string, inside = screen) {
  await user.click(inside.getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

describe('the registrations queue', () => {
  it('lists who is waiting, and the rejected ones on request', async () => {
    api.on('GET /admin/registrations?status=pending&page=1&limit=20', {
      data: [makeRow({ status: 'pending', admissionNo: null, courseCount: 0, monthlyTotal: 0 })],
    });
    api.on('GET /admin/registrations?status=rejected&page=1&limit=20', { data: [] });
    renderRoutes(
      [{ path: '/admin/registrations', element: <AdminRegistrationsPage /> }],
      '/admin/registrations',
    );
    const user = userEvent.setup();

    // DataTable draws each row twice (a table and cards); look in the table.
    const table = await screen.findByRole('table', { name: 'Registrations waiting' });
    expect(await within(table).findByText('CBSE, class 8')).toBeInTheDocument();
    expect(within(table).getByText('Sector 17, Chandigarh')).toBeInTheDocument();
    expect(within(table).getByRole('link', { name: 'Review: Meera Sharma' })).toHaveAttribute(
      'href',
      STUDENT,
    );

    await user.click(screen.getByRole('radio', { name: 'Rejected' }));
    expect(await screen.findByText('No rejected registrations')).toBeInTheDocument();
  });

  it('says so when nobody is waiting', async () => {
    api.on('GET /admin/registrations?status=pending&page=1&limit=20', { data: [] });
    renderRoutes(
      [{ path: '/admin/registrations', element: <AdminRegistrationsPage /> }],
      '/admin/registrations',
    );

    expect(await screen.findByText('Nobody is waiting')).toBeInTheDocument();
  });
});

describe('answering a registration', () => {
  it('approves it with a course and its fee in the same step', async () => {
    const approved = makeStudent({
      enrollments: [makeEnrollment()],
      monthlyTotal: 150000,
    });
    api.on(`POST /admin/registrations/${STUDENT_ID}/approve`, { data: approved });
    const user = openStudent(pending());

    expect(
      await screen.findByText('This registration is waiting for your answer'),
    ).toBeInTheDocument();
    // A registration has no courses or login to manage yet.
    expect(screen.queryByText('Courses and fees')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All registrations' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog', { name: 'Approve Meera Sharma?' });
    await user.click(await within(dialog).findByRole('button', { name: 'Add a course' }));

    // A row that is left empty stops the approval.
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));
    expect(await within(dialog).findByText('Choose a course.')).toBeInTheDocument();
    expect(within(dialog).getByText('Enter the monthly fee.')).toBeInTheDocument();

    // The branch's own courses come first; the others say where they stand.
    await user.click(within(dialog).getByRole('combobox', { name: 'Course 1' }));
    const options = within(dialog).getAllByRole('option');
    expect(options[0]).toHaveTextContent('CBSE-8-Mathematics');
    expect(options[1]).toHaveTextContent('CBSE-8-Science (not taught at this branch)');
    await user.click(options[0] as HTMLElement);
    await user.type(within(dialog).getByLabelText('Monthly fee (₹)'), '1500');
    expect(within(dialog).getByText('₹1,500.00')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));

    // The page becomes the student's: admission number, courses and login.
    expect(await screen.findByText('SS-2026-0001')).toBeInTheDocument();
    expect(screen.getByText('Courses and fees')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'All students' })).toBeInTheDocument();
    expect(api.callsTo(`POST /admin/registrations/${STUDENT_ID}/approve`)[0]?.body).toEqual({
      enrollments: [{ courseId: MATHS_ID, monthlyFee: 150000 }],
    });
  });

  it('approves it with no courses, which can be given later', async () => {
    api.on(`POST /admin/registrations/${STUDENT_ID}/approve`, { data: makeStudent() });
    const user = openStudent(pending());

    await user.click(await screen.findByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog', { name: 'Approve Meera Sharma?' });
    await within(dialog).findByText('No courses yet. Add the first one below.');
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));

    expect(await screen.findByText('SS-2026-0001')).toBeInTheDocument();
    expect(api.callsTo(`POST /admin/registrations/${STUDENT_ID}/approve`)[0]?.body).toEqual({
      enrollments: [],
    });
  });

  it('shows the server’s refusal on the row it is about', async () => {
    api.on(`POST /admin/registrations/${STUDENT_ID}/approve`, {
      status: 400,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Some fields are invalid.',
        fields: { 'enrollments.0.courseId': ['This course is archived. Choose another.'] },
      },
    });
    const user = openStudent(pending());

    await user.click(await screen.findByRole('button', { name: 'Approve' }));
    const dialog = await screen.findByRole('dialog', { name: 'Approve Meera Sharma?' });
    await user.click(await within(dialog).findByRole('button', { name: 'Add a course' }));
    await user.click(within(dialog).getByRole('combobox', { name: 'Course 1' }));
    await user.click(within(dialog).getByRole('option', { name: 'CBSE-8-Mathematics' }));
    await user.type(within(dialog).getByLabelText('Monthly fee (₹)'), '1500');
    await user.click(within(dialog).getByRole('button', { name: 'Approve' }));

    expect(
      await within(dialog).findByText('This course is archived. Choose another.'),
    ).toBeInTheDocument();
    // Still a registration, and the dialog stays open.
    expect(screen.getByText('Waiting for approval')).toBeInTheDocument();
  });

  it('rejects it only with a reason, which the family will read', async () => {
    const reason = 'The class 8 batch at this branch is full until April.';
    api.on(`POST /admin/registrations/${STUDENT_ID}/reject`, {
      data: pending({ status: 'rejected', rejectReason: reason }),
    });
    const user = openStudent(pending());

    await user.click(await screen.findByRole('button', { name: 'Reject' }));
    const dialog = await screen.findByRole('dialog', {
      name: "Reject Meera Sharma's registration?",
    });
    await user.click(within(dialog).getByRole('button', { name: 'Reject registration' }));
    await waitFor(() => expect(within(dialog).getByLabelText('Reason')).toBeInvalid());
    expect(api.callsTo(`POST /admin/registrations/${STUDENT_ID}/reject`)).toHaveLength(0);

    await user.type(within(dialog).getByLabelText('Reason'), reason);
    await user.click(within(dialog).getByRole('button', { name: 'Reject registration' }));

    expect(await screen.findByText('You rejected this registration')).toBeInTheDocument();
    expect(screen.getByText(new RegExp(reason))).toBeInTheDocument();
    // A rejected registration can still be approved.
    expect(screen.getByRole('button', { name: 'Approve it after all' })).toBeInTheDocument();
    expect(api.callsTo(`POST /admin/registrations/${STUDENT_ID}/reject`)[0]?.body).toEqual({
      reason,
    });
  });
});

describe('the students list', () => {
  const list = (query: string) => `GET /admin/students?page=1&limit=20${query}`;

  it('starts with the active students, and sends the search and the filters', async () => {
    api.on(list('&status=active'), { data: [makeRow()] });
    api.on(list('&q=meera&status=active'), { data: [makeRow()] });
    api.on(list('&q=meera&status=active&classLevel=10'), { data: [] });
    api.on(list(''), { data: [makeRow(), makeRow({ id: 'x2', name: 'Aarav Mehta' })] });
    renderRoutes([{ path: '/admin/students', element: <AdminStudentsPage /> }], '/admin/students');
    const user = userEvent.setup({ delay: null });

    const table = await screen.findByRole('table', { name: 'Students' });
    expect(
      await within(table).findByRole('link', { name: /^Meera Sharma.*SS-2026-0001/ }),
    ).toHaveAttribute('href', STUDENT);
    // Money the Indian way, and the status in words.
    expect(within(table).getByText('₹1,500.00')).toBeInTheDocument();
    expect(within(table).getByText('Active')).toBeInTheDocument();

    // The search is sent when asked for, not on every letter.
    await user.type(screen.getByRole('textbox', { name: 'Search' }), ' meera ');
    expect(api.calls.some((call) => call.path.includes('q='))).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Search' }));
    expect(await screen.findByRole('table', { name: 'Students matching “meera”' })).toBeVisible();

    await choose(user, /Class/, 'Class 10');
    expect(await screen.findByText('No student matches these choices')).toBeInTheDocument();

    // One press takes every choice off, the status too.
    await user.click(screen.getByRole('button', { name: 'Show every student' }));
    expect(
      await within(await screen.findByRole('table', { name: 'Students' })).findByText(
        'Aarav Mehta',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Search' })).toHaveValue('');
    expect(screen.getByRole('radio', { name: 'All' })).toBeChecked();
  });

  it('offers to add the first student when there are none', async () => {
    api.on(list('&status=active'), { data: [] });
    renderRoutes([{ path: '/admin/students', element: <AdminStudentsPage /> }], '/admin/students');

    expect(await screen.findByText('No students yet')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Add a student' })[0]).toHaveAttribute(
      'href',
      '/admin/students/new',
    );
  });
});

describe('adding a student', () => {
  it(
    'keeps the form when the username is taken, then shows the temporary password once',
    async () => {
      let taken = true;
      api.on('POST /admin/students', () => {
        if (taken) {
          taken = false;
          return {
            status: 409,
            error: {
              code: 'USERNAME_TAKEN',
              message: 'That username is already taken. Choose another.',
              fields: { username: ['That username is already taken. Choose another.'] },
            },
          };
        }
        return {
          status: 201,
          data: {
            student: makeStudent({ mustChangePassword: true }),
            temporaryPassword: 'Kq7m-Xw3p-Hn9d',
            emailedTo: ['anita@example.com'],
          },
        };
      });
      api.on(`GET ${STUDENT}`, { data: makeStudent({ mustChangePassword: true }) });
      renderRoutes(
        [
          { path: '/admin/students/new', element: <AdminStudentFormPage /> },
          { path: '/admin/students/:id', element: <p>the new student’s page</p> },
        ],
        '/admin/students/new',
      );
      const user = userEvent.setup({ delay: null });

      // An empty form is not sent, and says so at the top.
      await user.click(screen.getByRole('button', { name: 'Add student' }));
      expect(
        await screen.findByText('Some details need a look. Each one is marked below.'),
      ).toBeInTheDocument();
      expect(api.callsTo('POST /admin/students')).toHaveLength(0);

      await user.type(screen.getByLabelText('Student’s full name'), 'Meera Sharma');
      await choose(user, /Day/, '21');
      await choose(user, /Month/, 'Feb');
      await choose(user, /Year/, '2012');
      await user.type(screen.getByLabelText('School'), 'St. Anne’s Convent School');
      await user.click(screen.getByRole('button', { name: 'CBSE' }));
      await choose(user, /Class/, 'Class 8');
      await user.type(screen.getByLabelText('Parent’s or guardian’s name'), 'Anita Sharma');
      await user.click(screen.getByRole('radio', { name: 'Father' }));
      await user.type(screen.getByLabelText('Mobile number'), '98765 43210');
      await user.type(screen.getByLabelText('Email'), 'anita@example.com');
      await user.type(screen.getByLabelText('House or flat, and street'), '12 Model Town');
      await user.type(screen.getByLabelText('Area or sector'), 'Sector 17');
      await user.type(screen.getByLabelText('City'), 'Chandigarh');
      await user.type(screen.getByLabelText('State'), 'Chandigarh');
      await user.type(screen.getByLabelText('PIN code'), '160017');
      await choose(user, /Branch/, 'Sector 17, Chandigarh');
      await user.type(screen.getByLabelText('Username'), 'meera.s');
      await user.click(screen.getByRole('switch', { name: /Also email the username/ }));
      await user.click(screen.getByRole('button', { name: 'Add student' }));

      expect(
        await screen.findByText('That username is already taken. Choose another.'),
      ).toBeInTheDocument();
      expect(screen.getByLabelText('Student’s full name')).toHaveValue('Meera Sharma');

      await user.click(screen.getByRole('button', { name: 'Add student' }));
      const dialog = await screen.findByRole('dialog', { name: 'Meera Sharma is added' });
      expect(within(dialog).getByText('Kq7m-Xw3p-Hn9d')).toBeInTheDocument();
      expect(within(dialog).getByText('This is the only time it is shown')).toBeInTheDocument();
      expect(within(dialog).getByText('To anita@example.com.')).toBeInTheDocument();
      expect(api.callsTo('POST /admin/students')[1]?.body).toMatchObject({
        name: 'Meera Sharma',
        dateOfBirth: '2012-02-21',
        board: 'CBSE',
        classLevel: '8',
        parent: { name: 'Anita Sharma', relation: 'father', phone: '9876543210' },
        branchId: sector17.id,
        username: 'meera.s',
        emailPassword: true,
      });
      // The admin never chooses the password.
      expect(api.callsTo('POST /admin/students')[1]?.body).not.toHaveProperty('password');

      await user.click(within(dialog).getByRole('button', { name: 'I have noted it' }));
      expect(await screen.findByText('the new student’s page')).toBeInTheDocument();
    },
    LONG,
  );
});

describe('a student’s page', () => {
  const enrolled = () =>
    makeStudent({
      enrollments: [
        makeEnrollment(),
        makeEnrollment({
          id: '64b0000000000000000000e2',
          courseId: SCIENCE_ID,
          courseName: 'CBSE-8-Science',
          monthlyFee: 120000,
          startDate: '2026-04-01',
          endDate: '2026-09-30',
          isActive: false,
        }),
      ],
      monthlyTotal: 150000,
    });

  it('saves the courses as a whole list, with each fee in paise', async () => {
    api.on(`PUT ${STUDENT}/enrollments`, ({ body }) => {
      const sent = (body as { enrollments: Array<{ courseId: string; monthlyFee: number }> })
        .enrollments;
      return {
        data: makeStudent({
          enrollments: sent.map((item, index) =>
            makeEnrollment({
              id: `64b0000000000000000000f${index}`,
              courseId: item.courseId,
              courseName: item.courseId === MATHS_ID ? 'CBSE-8-Mathematics' : 'CBSE-8-Science',
              monthlyFee: item.monthlyFee,
            }),
          ),
        }),
      };
    });
    const user = openStudent(enrolled());

    // The current course is in the editor; the one that ended is history below it.
    const fee = await screen.findByLabelText('Monthly fee (₹)');
    expect(fee).toHaveValue('1,500');
    expect(screen.getByRole('combobox', { name: 'Course 1' })).toHaveValue('CBSE-8-Mathematics');
    expect(screen.getByText('1 Apr 2026 to 30 Sept 2026 · ₹1,200.00 a month')).toBeInTheDocument();

    await user.clear(fee);
    await user.type(fee, '1800.50');
    expect(screen.getAllByText('You have changes that are not saved yet.').length).toBeGreaterThan(
      0,
    );
    await user.click(screen.getByRole('button', { name: 'Add a course' }));
    await user.click(screen.getByRole('combobox', { name: 'Course 2' }));
    // A course already on the list is not offered twice.
    expect(screen.queryByRole('option', { name: 'CBSE-8-Mathematics' })).not.toBeInTheDocument();
    await user.click(
      screen.getByRole('option', { name: 'CBSE-8-Science (not taught at this branch)' }),
    );
    await user.type(screen.getAllByLabelText('Monthly fee (₹)')[1] as HTMLElement, '1,200');
    expect(screen.getByText('₹3,000.50')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save courses' }));

    await waitFor(() =>
      expect(api.callsTo(`PUT ${STUDENT}/enrollments`)[0]?.body).toEqual({
        enrollments: [
          { courseId: MATHS_ID, monthlyFee: 180050 },
          { courseId: SCIENCE_ID, monthlyFee: 120000 },
        ],
      }),
    );

    // Taking a course off the list and saving ends it.
    await user.click(await screen.findByRole('button', { name: 'Remove course 2' }));
    await user.click(screen.getByRole('button', { name: 'Save courses' }));
    await waitFor(() =>
      expect(api.callsTo(`PUT ${STUDENT}/enrollments`)[1]?.body).toEqual({
        enrollments: [{ courseId: MATHS_ID, monthlyFee: 180050 }],
      }),
    );
  });

  it('will not save a fee that is not an amount', async () => {
    const user = openStudent(enrolled());

    const fee = await screen.findByLabelText('Monthly fee (₹)');
    await user.clear(fee);
    await user.type(fee, 'fifteen hundred');
    expect(screen.getByText('Enter an amount, such as 1500 or 1500.50.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Save courses' }));

    expect(await screen.findByText('Enter the monthly fee.')).toBeInTheDocument();
    expect(api.callsTo(`PUT ${STUDENT}/enrollments`)).toHaveLength(0);
  });

  it('saves a correction to the details, sending the whole form', async () => {
    api.on(`PATCH ${STUDENT}`, { data: makeStudent({ school: 'DAV Public School' }) });
    const user = openStudent(makeStudent());

    const school = await screen.findByLabelText('School');
    expect(school).toHaveValue('St. Anne’s Convent School');
    expect(screen.getByRole('combobox', { name: /Year/ })).toHaveTextContent('2012');
    await waitFor(() =>
      expect(screen.getByRole('combobox', { name: /Branch/ })).toHaveTextContent(
        'Sector 17, Chandigarh',
      ),
    );
    await user.clear(school);
    await user.type(school, 'DAV Public School');
    await user.click(screen.getByRole('button', { name: 'Save details' }));

    await waitFor(() => expect(api.callsTo(`PATCH ${STUDENT}`)).toHaveLength(1));
    expect(api.callsTo(`PATCH ${STUDENT}`)[0]?.body).toMatchObject({
      name: 'Meera Sharma',
      school: 'DAV Public School',
      dateOfBirth: '2012-02-21',
      classLevel: '8',
      parent: { relation: 'mother', phone: '9876543210', email: 'anita@example.com' },
      address: { pincode: '160017' },
      branchId: sector17.id,
    });
    // The username is not part of the details: it never changes.
    expect(api.callsTo(`PATCH ${STUDENT}`)[0]?.body).not.toHaveProperty('username');
  });

  it('resets the password and shows the new temporary one once', async () => {
    api.on(`POST ${STUDENT}/reset-password`, {
      data: { temporaryPassword: 'Kq7m-Xw3p-Hn9d', emailedTo: ['anita@example.com'] },
    });
    const user = openStudent(makeStudent());

    await user.click(await screen.findByRole('button', { name: 'Reset password' }));
    const confirm = await screen.findByRole('dialog', { name: "Reset Meera Sharma's password?" });
    await user.click(within(confirm).getByRole('switch', { name: /Also email it to the family/ }));
    await user.click(within(confirm).getByRole('button', { name: 'Reset password' }));

    const shown = await screen.findByRole('dialog', { name: 'The new temporary password' });
    expect(within(shown).getByText('meera.s')).toBeInTheDocument();
    expect(within(shown).getByText('Kq7m-Xw3p-Hn9d')).toBeInTheDocument();
    expect(within(shown).getByText('To anita@example.com.')).toBeInTheDocument();
    expect(api.callsTo(`POST ${STUDENT}/reset-password`)[0]?.body).toEqual({
      emailPassword: true,
    });
  });

  it('cannot email a password when the record has no address', async () => {
    const user = openStudent(
      makeStudent({ parent: { ...makeStudent().parent, email: null }, email: null }),
    );

    await user.click(await screen.findByRole('button', { name: 'Reset password' }));
    const confirm = await screen.findByRole('dialog', { name: "Reset Meera Sharma's password?" });

    expect(within(confirm).getByRole('switch', { name: /Also email it/ })).toBeDisabled();
    expect(
      within(confirm).getByText('There is no email address on this record.'),
    ).toBeInTheDocument();
  });

  it('disables the account after asking, and turns it back on', async () => {
    api.on(`POST ${STUDENT}/disable`, { data: makeStudent({ status: 'disabled' }) });
    api.on(`POST ${STUDENT}/enable`, { data: makeStudent() });
    const user = openStudent(makeStudent());

    await user.click(await screen.findByRole('button', { name: 'Disable account' }));
    const confirm = await screen.findByRole('dialog', {
      name: "Disable Meera Sharma's account?",
    });
    expect(api.callsTo(`POST ${STUDENT}/disable`)).toHaveLength(0);
    await user.click(within(confirm).getByRole('button', { name: 'Disable account' }));

    // The status is in words, and the button now undoes it.
    expect(await screen.findByText('Disabled')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Turn the account back on' }));
    expect(await screen.findByText('Active')).toBeInTheDocument();
    expect(api.callsTo(`POST ${STUDENT}/enable`)).toHaveLength(1);
  });

  it('says that a temporary password is still in use', async () => {
    openStudent(makeStudent({ mustChangePassword: true }));

    expect(
      await screen.findByText(/has a temporary password, and must choose a new one/),
    ).toBeInTheDocument();
  });

  it('says so when the address is for nobody', async () => {
    api.on(`GET ${STUDENT}`, {
      status: 404,
      error: { code: 'NOT_FOUND', message: 'Student not found.' },
    });
    renderRoutes([{ path: '/admin/students/:id', element: <AdminStudentPage /> }], STUDENT);

    expect(await screen.findByText('This student was not found')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'All students' })[0]).toHaveAttribute(
      'href',
      '/admin/students',
    );
  });
});
