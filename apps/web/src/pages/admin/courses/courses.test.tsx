import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminCourse, Material } from '@study-shack/shared';
import { applySession, resetAuthStoreForTests } from '../../../features/auth/auth-store.ts';
import { splitLinks } from '../../../features/courses/linked-text.tsx';
import { checkPhotos } from '../../../features/courses/material-photos.ts';
import { makeSession, mockApi, type ApiMock } from '../../../test/api-mock.ts';
import { makeBranch, renderRoutes } from '../../../test/render.tsx';
import { AdminCourseFormPage } from './admin-course-form-page.tsx';
import { AdminCoursePage } from './admin-course-page.tsx';
import { AdminCoursesPage } from './admin-courses-page.tsx';

let api: ApiMock;

const COURSE_ID = '64b0000000000000000000c1';
const MATERIAL_ID = '64b0000000000000000000d1';
const STAMP = '2026-12-07T09:00:00.000Z';

const sector17 = { ...makeBranch({ name: 'Sector 17' }), isActive: true };
const sector35 = {
  ...makeBranch({ id: '64b000000000000000000002', name: 'Sector 35' }),
  isActive: false,
};

function makeCourse(overrides: Partial<AdminCourse> = {}): AdminCourse {
  return {
    id: COURSE_ID,
    name: 'CBSE-10-Mathematics',
    board: 'CBSE',
    classLevel: '10',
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

function makeMaterial(overrides: Partial<Material> = {}): Material {
  return {
    id: MATERIAL_ID,
    courseId: COURSE_ID,
    title: 'Chapter 1: Real numbers',
    description: 'Read pages 1 to 14.\nThen try https://example.com/sheet.',
    links: [{ label: 'NCERT chapter', url: 'https://ncert.nic.in/textbook.php' }],
    images: [],
    pinned: false,
    createdAt: STAMP,
    updatedAt: STAMP,
    ...overrides,
  };
}

const MATERIALS = `GET /admin/courses/${COURSE_ID}/materials?page=1&limit=10`;
const BRANCHES = 'GET /admin/branches?page=1&limit=100';

beforeEach(() => {
  api = mockApi();
  api.on(BRANCHES, { data: [sector17, sector35] });
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetAuthStoreForTests();
});

function openNewCourse() {
  renderRoutes(
    [
      { path: '/admin/courses/new', element: <AdminCourseFormPage /> },
      { path: '/admin/courses/:id', element: <p>the saved course page</p> },
    ],
    '/admin/courses/new',
  );
  return userEvent.setup();
}

async function chooseClass(user: ReturnType<typeof userEvent.setup>, label: string) {
  await user.click(screen.getByRole('combobox', { name: /Class/ }));
  await user.click(await screen.findByRole('option', { name: label }));
}

describe('adding a course', () => {
  it('shows the name as it is built, and saves the three parts with the branches', async () => {
    api.on('POST /admin/courses', { status: 201, data: makeCourse() });
    const user = openNewCourse();

    expect(screen.getByText('Fill in the board, the class and the subject')).toBeInTheDocument();
    // A common board is one press away; any other can be typed.
    await user.click(screen.getByRole('button', { name: 'CBSE' }));
    expect(screen.getByLabelText('Board')).toHaveValue('CBSE');
    await chooseClass(user, 'Class 10');
    await user.type(screen.getByLabelText('Subject'), 'Mathematics');
    expect(screen.getByText('CBSE-10-Mathematics')).toBeInTheDocument();

    // A hidden branch can be chosen too, and says that it is hidden.
    await user.click(await screen.findByRole('checkbox', { name: /Sector 17/ }));
    expect(screen.getByRole('checkbox', { name: /Sector 35/ })).toHaveAccessibleName(
      /hidden from the website/,
    );
    await user.click(screen.getByRole('button', { name: 'Add course' }));

    expect(await screen.findByText('the saved course page')).toBeInTheDocument();
    expect(api.callsTo('POST /admin/courses')[0]?.body).toEqual({
      board: 'CBSE',
      classLevel: '10',
      subject: 'Mathematics',
      description: '',
      branchIds: [sector17.id],
    });
  });

  it('will not send a subject with a hyphen, which would blur the name', async () => {
    const user = openNewCourse();
    await user.type(screen.getByLabelText('Board'), 'ICSE');
    await chooseClass(user, 'Class 9');
    await user.type(screen.getByLabelText('Subject'), 'Pre-Calculus');
    await user.click(screen.getByRole('button', { name: 'Add course' }));

    expect(
      await screen.findByText('Use letters, numbers and spaces only (no hyphens).'),
    ).toBeInTheDocument();
    expect(api.callsTo('POST /admin/courses')).toHaveLength(0);
  });

  it('asks for a class', async () => {
    const user = openNewCourse();
    await user.type(screen.getByLabelText('Board'), 'CBSE');
    await user.type(screen.getByLabelText('Subject'), 'Science');
    await user.click(screen.getByRole('button', { name: 'Add course' }));

    expect(await screen.findByText('Choose a class from 1 to 12.')).toBeInTheDocument();
    expect(api.callsTo('POST /admin/courses')).toHaveLength(0);
  });

  it('puts the server’s "already exists" beside the subject', async () => {
    api.on('POST /admin/courses', {
      status: 409,
      error: {
        code: 'COURSE_EXISTS',
        message: 'A course named CBSE-10-Mathematics already exists.',
        fields: { subject: ['A course named CBSE-10-Mathematics already exists.'] },
      },
    });
    const user = openNewCourse();
    await user.type(screen.getByLabelText('Board'), 'cbse');
    await chooseClass(user, 'Class 10');
    await user.type(screen.getByLabelText('Subject'), 'MATHEMATICS');
    await user.click(screen.getByRole('button', { name: 'Add course' }));

    expect(
      await screen.findByText('A course named CBSE-10-Mathematics already exists.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Subject')).toBeInvalid();
    expect(screen.queryByText('the saved course page')).not.toBeInTheDocument();
  });
});

describe('editing a course', () => {
  function openEdit(course: AdminCourse) {
    api.on(`GET /admin/courses/${COURSE_ID}`, { data: course });
    renderRoutes(
      [
        { path: '/admin/courses/:id/edit', element: <AdminCourseFormPage /> },
        { path: '/admin/courses', element: <p>the list of courses</p> },
      ],
      `/admin/courses/${COURSE_ID}/edit`,
    );
    return userEvent.setup();
  }

  it('starts from the saved details', async () => {
    api.on(`PATCH /admin/courses/${COURSE_ID}`, { data: makeCourse({ subject: 'Maths' }) });
    const user = openEdit(makeCourse());

    expect(await screen.findByLabelText('Subject')).toHaveValue('Mathematics');
    expect(await screen.findByRole('checkbox', { name: /Sector 17/ })).toBeChecked();
    await user.clear(screen.getByLabelText('Subject'));
    await user.type(screen.getByLabelText('Subject'), 'Maths');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(api.callsTo(`PATCH /admin/courses/${COURSE_ID}`)).toHaveLength(1));
    expect(api.callsTo(`PATCH /admin/courses/${COURSE_ID}`)[0]?.body).toMatchObject({
      board: 'CBSE',
      classLevel: '10',
      subject: 'Maths',
      branchIds: [sector17.id],
    });
  });

  it('archives a course, and offers to restore an archived one', async () => {
    api.on(`POST /admin/courses/${COURSE_ID}/archive`, {
      data: makeCourse({ status: 'archived' }),
    });
    const user = openEdit(makeCourse());

    await user.click(await screen.findByRole('button', { name: 'Archive course' }));

    expect(await screen.findByRole('button', { name: 'Restore course' })).toBeInTheDocument();
    expect(screen.getByText('Archived')).toBeInTheDocument();
  });

  it('deletes only after a second, clearly worded step', async () => {
    api.on(`DELETE /admin/courses/${COURSE_ID}`, { data: { deleted: true } });
    const user = openEdit(makeCourse({ materialCount: 3 }));

    await user.click(await screen.findByRole('button', { name: 'Delete course' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete CBSE-10-Mathematics?' });
    expect(
      within(dialog).getByText(/its 3 study material items and their photos/),
    ).toBeInTheDocument();
    expect(api.callsTo(`DELETE /admin/courses/${COURSE_ID}`)).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Delete for good' }));

    expect(await screen.findByText('the list of courses')).toBeInTheDocument();
  });
});

describe('the list of courses', () => {
  it('lists active courses first, and asks the server again for another status', async () => {
    api.on('GET /admin/courses?page=1&limit=20&status=active', {
      data: [makeCourse({ materialCount: 4 })],
    });
    api.on('GET /admin/courses?page=1&limit=20&status=archived', {
      data: [
        makeCourse({ id: '64b0000000000000000000c2', name: 'ICSE-8-Science', status: 'archived' }),
      ],
    });
    renderRoutes([{ path: '/admin/courses', element: <AdminCoursesPage /> }], '/admin/courses');
    const user = userEvent.setup();

    const table = await screen.findByRole('table');
    expect(
      await within(table).findByRole('link', { name: /^CBSE-10-Mathematics/ }),
    ).toHaveAttribute('href', `/admin/courses/${COURSE_ID}`);
    expect(within(table).getByText('Sector 17')).toBeInTheDocument();
    expect(within(table).getByText('Active')).toBeInTheDocument();

    await user.click(screen.getByRole('radio', { name: 'Archived' }));

    expect(
      await within(screen.getByRole('table')).findByRole('link', { name: /^ICSE-8-Science/ }),
    ).toBeInTheDocument();
  });

  it('points to "Add a course" while there is none', async () => {
    api.on('GET /admin/courses?page=1&limit=20&status=active', { data: [] });
    renderRoutes([{ path: '/admin/courses', element: <AdminCoursesPage /> }], '/admin/courses');

    expect(await screen.findByText('No active courses')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'Add a course' })[0]).toHaveAttribute(
      'href',
      '/admin/courses/new',
    );
  });
});

describe('a course and its study material', () => {
  function openCourse(course: AdminCourse = makeCourse()) {
    applySession(makeSession());
    api.on(`GET /admin/courses/${COURSE_ID}`, { data: course });
    const view = renderRoutes(
      [{ path: '/admin/courses/:id', element: <AdminCoursePage /> }],
      `/admin/courses/${COURSE_ID}`,
    );
    return { user: userEvent.setup(), view };
  }

  it('says why a course is not on the website', async () => {
    api.on(MATERIALS, { data: [] });
    openCourse(makeCourse({ branches: [] }));

    expect(await screen.findByText('Not on the website yet')).toBeInTheDocument();
    expect(await screen.findByText('No study material yet')).toBeInTheDocument();
  });

  it('shows an item’s text with its line breaks, its links and its pin', async () => {
    api.on(MATERIALS, { data: [makeMaterial({ pinned: true })] });
    openCourse();

    const item = await screen.findByRole('article', { name: 'Chapter 1: Real numbers' });
    expect(within(item).getByText('Pinned')).toBeInTheDocument();
    // The address typed in the text is a link; the full stop after it is not part of it.
    expect(
      within(item).getByRole('link', { name: /^https:\/\/example\.com\/sheet/ }),
    ).toHaveAttribute('href', 'https://example.com/sheet');
    const link = within(item).getByRole('link', { name: /NCERT chapter/ });
    expect(link).toHaveAttribute('href', 'https://ncert.nic.in/textbook.php');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('fetches a photo with the login, never as a plain picture address', async () => {
    const url = `/files/materials/${MATERIAL_ID}/abcdefghij0123456789.webp`;
    api.on(MATERIALS, {
      data: [
        makeMaterial({
          images: [{ key: 'abcdefghij0123456789.webp', url, width: 1600, height: 800 }],
        }),
      ],
    });
    api.on(`GET ${url}`, { data: {} });
    openCourse();

    const photo = await screen.findByRole('img', { name: 'Photo 1 of Chapter 1: Real numbers' });
    // The picture is shown from memory (a blob: address), not from the API's address.
    expect(photo.getAttribute('src')).toMatch(/^blob:/);
    expect(api.callsTo(`GET ${url}`)[0]?.headers.Authorization).toBe('Bearer token-1');
  });

  it('says so when a photo cannot be loaded', async () => {
    const url = `/files/materials/${MATERIAL_ID}/abcdefghij0123456789.webp`;
    api.on(MATERIALS, {
      data: [
        makeMaterial({
          images: [{ key: 'abcdefghij0123456789.webp', url, width: 1600, height: 800 }],
        }),
      ],
    });
    api.on(`GET ${url}`, {
      status: 404,
      error: { code: 'FILE_NOT_FOUND', message: 'This file was not found.' },
    });
    openCourse();

    expect(
      await screen.findByRole('img', {
        name: 'Photo 1 of Chapter 1: Real numbers (could not load)',
      }),
    ).toBeInTheDocument();
  });

  it('adds an item with text, a link and a photo', async () => {
    api.on(MATERIALS, { data: [] });
    api.on(`POST /admin/courses/${COURSE_ID}/materials`, {
      status: 201,
      data: makeMaterial(),
    });
    api.on(`POST /admin/materials/${MATERIAL_ID}/images`, { status: 201, data: makeMaterial() });
    const { user } = openCourse();

    await user.click((await screen.findAllByRole('button', { name: 'Add material' }))[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'Add study material' });
    await user.type(within(dialog).getByLabelText('Title'), 'Chapter 1: Real numbers');
    await user.type(within(dialog).getByLabelText(/^Text/), 'Read pages 1 to 14.');
    await user.click(within(dialog).getByRole('button', { name: 'Add a link' }));
    await user.type(within(dialog).getByLabelText('Link 1 name'), 'NCERT chapter');

    // An address without https:// is stopped before anything is sent.
    await user.type(within(dialog).getByLabelText('Link 1 address'), 'ncert.nic.in');
    await user.click(within(dialog).getByRole('button', { name: 'Add material' }));
    expect(
      await within(dialog).findByText(
        'Enter a full web address that starts with https:// or http://.',
      ),
    ).toBeInTheDocument();
    expect(api.callsTo(`POST /admin/courses/${COURSE_ID}/materials`)).toHaveLength(0);

    await user.clear(within(dialog).getByLabelText('Link 1 address'));
    await user.type(within(dialog).getByLabelText('Link 1 address'), 'https://ncert.nic.in/a');
    const picker = dialog.querySelector<HTMLInputElement>('input[type="file"]')!;
    await user.upload(picker, new File(['notes'], 'page-1.jpg', { type: 'image/jpeg' }));
    expect(within(dialog).getByText('page-1.jpg')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Add material' }));

    // The text goes first, then the photo to the item that now exists.
    await waitFor(() =>
      expect(api.callsTo(`POST /admin/materials/${MATERIAL_ID}/images`)).toHaveLength(1),
    );
    expect(api.callsTo(`POST /admin/courses/${COURSE_ID}/materials`)[0]?.body).toEqual({
      title: 'Chapter 1: Real numbers',
      description: 'Read pages 1 to 14.',
      links: [{ label: 'NCERT chapter', url: 'https://ncert.nic.in/a' }],
      pinned: false,
      notifyStudents: false,
    });
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: 'Add study material' })).not.toBeInTheDocument(),
    );
  });

  it('tells the course’s students about a new item when asked', async () => {
    api.on(MATERIALS, { data: [] });
    api.on(`POST /admin/courses/${COURSE_ID}/materials`, { status: 201, data: makeMaterial() });
    const { user } = openCourse();

    await user.click((await screen.findAllByRole('button', { name: 'Add material' }))[0]!);
    const dialog = await screen.findByRole('dialog', { name: 'Add study material' });
    await user.type(within(dialog).getByLabelText('Title'), 'Chapter 2: Polynomials');
    await user.click(within(dialog).getByRole('switch', { name: /Tell the students/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Add material' }));

    await waitFor(() =>
      expect(api.callsTo(`POST /admin/courses/${COURSE_ID}/materials`)).toHaveLength(1),
    );
    expect(api.callsTo(`POST /admin/courses/${COURSE_ID}/materials`)[0]?.body).toMatchObject({
      title: 'Chapter 2: Polynomials',
      notifyStudents: true,
    });
  });

  it('opens an item for editing with its saved details, and no photo picker', async () => {
    api.on(MATERIALS, { data: [makeMaterial()] });
    api.on(`PATCH /admin/materials/${MATERIAL_ID}`, { data: makeMaterial({ pinned: true }) });
    const { user } = openCourse();

    await user.click(await screen.findByRole('button', { name: /^Edit: Chapter 1/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit study material' });
    expect(within(dialog).getByLabelText('Title')).toHaveValue('Chapter 1: Real numbers');
    expect(within(dialog).getByLabelText('Link 1 address')).toHaveValue(
      'https://ncert.nic.in/textbook.php',
    );
    expect(dialog.querySelector('input[type="file"]')).toBeNull();
    await user.click(within(dialog).getByRole('switch', { name: /Pin to the top/ }));
    await user.click(within(dialog).getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(api.callsTo(`PATCH /admin/materials/${MATERIAL_ID}`)[0]?.body).toMatchObject({
        title: 'Chapter 1: Real numbers',
        pinned: true,
      }),
    );
  });

  it('refuses a photo over 5 MB before uploading it', async () => {
    api.on(MATERIALS, { data: [makeMaterial()] });
    const { user } = openCourse();

    const item = await screen.findByRole('article', { name: 'Chapter 1: Real numbers' });
    const picker = item.querySelector<HTMLInputElement>('input[type="file"]')!;
    const big = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'board.jpg', {
      type: 'image/jpeg',
    });
    await user.upload(picker, big);

    expect(
      await within(item).findByText('“board.jpg” is larger than 5 MB. Choose a smaller photo.'),
    ).toBeInTheDocument();
    expect(api.callsTo(`POST /admin/materials/${MATERIAL_ID}/images`)).toHaveLength(0);
  });

  it('deletes an item only after it is confirmed', async () => {
    api.on(MATERIALS, { data: [makeMaterial()] });
    api.on(`DELETE /admin/materials/${MATERIAL_ID}`, { data: { deleted: true } });
    const { user } = openCourse();

    await user.click(await screen.findByRole('button', { name: /^Delete: Chapter 1/ }));
    const dialog = await screen.findByRole('dialog', {
      name: 'Delete “Chapter 1: Real numbers”?',
    });
    expect(api.callsTo(`DELETE /admin/materials/${MATERIAL_ID}`)).toHaveLength(0);
    await user.click(within(dialog).getByRole('button', { name: 'Delete for good' }));

    await waitFor(() =>
      expect(api.callsTo(`DELETE /admin/materials/${MATERIAL_ID}`)).toHaveLength(1),
    );
  });
});

describe('text and photo helpers', () => {
  it('finds web addresses in text and leaves the punctuation after them alone', () => {
    expect(splitLinks('See https://example.com/a?b=1, then (http://example.org).')).toEqual([
      { text: 'See ' },
      { text: 'https://example.com/a?b=1', href: 'https://example.com/a?b=1' },
      { text: ',' },
      { text: ' then (' },
      { text: 'http://example.org', href: 'http://example.org' },
      { text: ').' },
    ]);
    // Only web addresses become links.
    expect(splitLinks('javascript:alert(1) and www.example.com')).toEqual([
      { text: 'javascript:alert(1) and www.example.com' },
    ]);
  });

  it('counts the room left for photos', () => {
    const photo = new File(['x'], 'a.jpg', { type: 'image/jpeg' });
    expect(checkPhotos([photo], 1)).toBeNull();
    expect(checkPhotos([photo, photo], 1)).toBe('There is room for 1 more photo. Choose one.');
    expect(checkPhotos([photo], 0)).toMatch(/Remove one first/);
  });
});
