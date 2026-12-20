import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Material, MyCourse, MyProfile } from '@study-shack/shared';
import { applySession, resetAuthStoreForTests } from '../../features/auth/auth-store.ts';
import { makeSession, makeUser, mockApi, type ApiMock } from '../../test/api-mock.ts';
import { renderRoutes } from '../../test/render.tsx';
import {
  StudentCourseMaterialsPage,
  StudentMaterialsPage,
} from './materials/student-materials-page.tsx';
import { StudentProfilePage } from './student-profile-page.tsx';

let api: ApiMock;

const STUDENT_ID = '64b0000000000000000000a1';
const MATHS_ID = '64b0000000000000000000c1';
const SCIENCE_ID = '64b0000000000000000000c2';
const MATERIAL_ID = '64b0000000000000000000d1';
const STAMP = '2026-12-07T09:00:00.000Z';

function makeMyCourse(overrides: Partial<MyCourse> = {}): MyCourse {
  return {
    id: MATHS_ID,
    name: 'CBSE-8-Mathematics',
    board: 'CBSE',
    classLevel: '8',
    subject: 'Mathematics',
    monthlyFee: 150000,
    materialCount: 2,
    latestMaterialAt: STAMP,
    ...overrides,
  };
}

function makeMaterial(overrides: Partial<Material> = {}): Material {
  return {
    id: MATERIAL_ID,
    courseId: MATHS_ID,
    title: 'Chapter 1: Rational numbers',
    description: 'Read pages 1 to 14.',
    links: [{ label: 'NCERT chapter', url: 'https://ncert.nic.in/textbook.php' }],
    images: [],
    pinned: false,
    createdAt: STAMP,
    updatedAt: STAMP,
    ...overrides,
  };
}

function makeProfile(overrides: Partial<MyProfile> = {}): MyProfile {
  return {
    id: STUDENT_ID,
    username: 'meera.s',
    name: 'Meera Sharma',
    status: 'active',
    admissionNo: 'SS-2026-0001',
    branch: { id: '64b000000000000000000001', name: 'Sector 17', city: 'Chandigarh' },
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
    enrollments: [
      {
        id: '64b0000000000000000000e1',
        courseId: MATHS_ID,
        courseName: 'CBSE-8-Mathematics',
        monthlyFee: 150000,
        startDate: '2026-12-07',
        endDate: null,
        isActive: true,
      },
      {
        id: '64b0000000000000000000e2',
        courseId: SCIENCE_ID,
        courseName: 'CBSE-8-Science',
        monthlyFee: 120050,
        startDate: '2026-12-07',
        endDate: null,
        isActive: true,
      },
    ],
    monthlyTotal: 270050,
    ...overrides,
  };
}

const MATERIALS = `GET /me/courses/${MATHS_ID}/materials?page=1&limit=10`;

beforeEach(() => {
  api = mockApi();
  applySession(makeSession(makeUser({ role: 'student', username: 'meera.s', name: 'Meera' })));
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetAuthStoreForTests();
});

function openMaterials(path: string) {
  renderRoutes(
    [
      { path: '/student/materials', element: <StudentMaterialsPage /> },
      { path: '/student/materials/:courseId', element: <StudentCourseMaterialsPage /> },
    ],
    path,
  );
  return userEvent.setup();
}

describe('a student’s study material', () => {
  it('lists the student’s own courses, each one a link to its material', async () => {
    api.on('GET /me/courses', {
      data: [
        makeMyCourse(),
        makeMyCourse({
          id: SCIENCE_ID,
          name: 'CBSE-8-Science',
          subject: 'Science',
          materialCount: 0,
          latestMaterialAt: null,
        }),
      ],
    });
    api.on(MATERIALS, { data: [makeMaterial()] });
    const user = openMaterials('/student/materials');

    const maths = await screen.findByRole('link', { name: /Mathematics/ });
    expect(maths).toHaveAttribute('href', `/student/materials/${MATHS_ID}`);
    expect(maths).toHaveTextContent('CBSE, class 8 · 2 items');
    expect(screen.getByRole('link', { name: /Science/ })).toHaveTextContent('Nothing posted yet');

    await user.click(maths);
    expect(
      await screen.findByRole('heading', { name: 'CBSE-8-Mathematics', level: 2 }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('article', { name: 'Chapter 1: Rational numbers' }),
    ).toBeInTheDocument();
  });

  it('says so when the student has no courses yet', async () => {
    api.on('GET /me/courses', { data: [] });
    openMaterials('/student/materials');

    expect(await screen.findByText('No courses yet')).toBeInTheDocument();
  });

  it('shows an item to read, with no way to change it', async () => {
    api.on('GET /me/courses', { data: [makeMyCourse()] });
    api.on(MATERIALS, { data: [makeMaterial({ pinned: true })] });
    openMaterials(`/student/materials/${MATHS_ID}`);

    const item = await screen.findByRole('article', { name: 'Chapter 1: Rational numbers' });
    expect(within(item).getByText('Pinned')).toBeInTheDocument();
    expect(within(item).getByText('Read pages 1 to 14.')).toBeInTheDocument();
    const link = within(item).getByRole('link', { name: /NCERT chapter/ });
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(screen.queryByRole('button', { name: /Edit|Delete|Add material/ })).toBeNull();
  });

  it('fetches photos with the login, and pages through them in the viewer', async () => {
    const first = `/files/materials/${MATERIAL_ID}/aaaaaaaaaaaaaaaaaaaa.webp`;
    const second = `/files/materials/${MATERIAL_ID}/bbbbbbbbbbbbbbbbbbbb.webp`;
    api.on('GET /me/courses', { data: [makeMyCourse()] });
    api.on(MATERIALS, {
      data: [
        makeMaterial({
          images: [
            { key: 'aaaaaaaaaaaaaaaaaaaa.webp', url: first, width: 1600, height: 800 },
            { key: 'bbbbbbbbbbbbbbbbbbbb.webp', url: second, width: 800, height: 1600 },
          ],
        }),
      ],
    });
    api.on(`GET ${first}`, { data: {} });
    api.on(`GET ${second}`, { data: {} });
    const user = openMaterials(`/student/materials/${MATHS_ID}`);

    const photo = await screen.findByRole('img', {
      name: 'Photo 1 of Chapter 1: Rational numbers',
    });
    expect(photo.getAttribute('src')).toMatch(/^blob:/);
    expect(api.callsTo(`GET ${first}`)[0]?.headers.Authorization).toBe('Bearer token-1');

    await user.click(
      screen.getByRole('button', { name: 'Open photo 1 of Chapter 1: Rational numbers' }),
    );
    const viewer = await screen.findByRole('dialog', { name: 'Photo 1 of 2' });
    await user.click(within(viewer).getByRole('button', { name: 'Next' }));
    expect(await screen.findByRole('dialog', { name: 'Photo 2 of 2' })).toBeInTheDocument();
    // The arrow keys do the same, and the last photo is followed by the first.
    await user.keyboard('{ArrowRight}');
    expect(await screen.findByRole('dialog', { name: 'Photo 1 of 2' })).toBeInTheDocument();
    await user.keyboard('{ArrowLeft}');
    expect(await screen.findByRole('dialog', { name: 'Photo 2 of 2' })).toBeInTheDocument();
  });

  it('says a course is not the student’s when the API refuses it', async () => {
    api.on('GET /me/courses', { data: [makeMyCourse()] });
    api.on(`GET /me/courses/${SCIENCE_ID}/materials?page=1&limit=10`, {
      status: 404,
      error: { code: 'COURSE_NOT_FOUND', message: 'This course was not found.' },
    });
    openMaterials(`/student/materials/${SCIENCE_ID}`);

    expect(await screen.findByText('This is not one of your courses')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: 'All my courses' })[0]).toHaveAttribute(
      'href',
      '/student/materials',
    );
  });

  it('offers another try when the material cannot load', async () => {
    api.on('GET /me/courses', { data: [makeMyCourse()] });
    api.on(MATERIALS, {
      status: 500,
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' },
    });
    openMaterials(`/student/materials/${MATHS_ID}`);

    expect(await screen.findByText('The study material could not load')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});

describe('a student’s profile', () => {
  function openProfile(profile: MyProfile = makeProfile()) {
    api.on('GET /me/profile', { data: profile });
    renderRoutes(
      [{ path: '/student/profile', element: <StudentProfilePage /> }],
      '/student/profile',
    );
    return userEvent.setup({ delay: null });
  }

  it('shows the academy’s record to read, and the courses with their fees', async () => {
    openProfile();

    expect(await screen.findByRole('heading', { name: 'Meera Sharma' })).toBeInTheDocument();
    const facts = screen.getByText('At the academy').parentElement as HTMLElement;
    expect(within(facts).getByText('SS-2026-0001')).toBeInTheDocument();
    expect(within(facts).getByText('CBSE, class 8')).toBeInTheDocument();
    expect(within(facts).getByText('Sector 17, Chandigarh')).toBeInTheDocument();
    expect(within(facts).getByText('21 Feb 2012')).toBeInTheDocument();
    // Nothing of the academy's side can be typed over.
    expect(screen.queryByLabelText('Student’s full name')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: /Class|Branch/ })).not.toBeInTheDocument();

    expect(screen.getByRole('link', { name: 'CBSE-8-Mathematics' })).toHaveAttribute(
      'href',
      `/student/materials/${MATHS_ID}`,
    );
    expect(screen.getByText('₹1,200.50 a month')).toBeInTheDocument();
    expect(screen.getByText('₹2,700.50')).toBeInTheDocument();
  });

  it('saves only the contact details', async () => {
    api.on('PATCH /me/profile', {
      data: makeProfile({
        phone: '9000011111',
        address: { ...makeProfile().address, pincode: '160018' },
      }),
    });
    const user = openProfile();

    const pin = await screen.findByLabelText('PIN code');
    expect(pin).toHaveValue('160017');
    await user.clear(pin);
    await user.type(pin, '12');
    await user.click(screen.getByRole('button', { name: 'Save contact details' }));
    expect(
      await screen.findByText('Some details need a look. Each one is marked below.'),
    ).toBeInTheDocument();
    expect(pin).toBeInvalid();
    expect(api.callsTo('PATCH /me/profile')).toHaveLength(0);

    await user.clear(pin);
    await user.type(pin, '160018');
    await user.type(screen.getByLabelText('Mobile (optional)'), '90000 11111');
    await user.click(screen.getByRole('button', { name: 'Save contact details' }));

    await waitFor(() => expect(api.callsTo('PATCH /me/profile')).toHaveLength(1));
    expect(api.callsTo('PATCH /me/profile')[0]?.body).toEqual({
      phone: '9000011111',
      address: {
        line1: '12 Model Town',
        area: 'Sector 17',
        city: 'Chandigarh',
        state: 'Chandigarh',
        pincode: '160018',
      },
      parent: { phone: '9876543210', email: 'anita@example.com' },
    });
    // The saved values come back into the form, tidied.
    await waitFor(() =>
      expect(screen.getByLabelText('Mobile (optional)')).toHaveValue('9000011111'),
    );
    expect(screen.queryByText('You have changes that are not saved yet.')).not.toBeInTheDocument();
  });

  it('shows the server’s refusal to drop the last email address', async () => {
    const message = 'Keep one email address, the parent’s or the student’s, so we can reach you.';
    api.on('PATCH /me/profile', {
      status: 400,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Some fields are invalid.',
        fields: { 'parent.email': [message] },
      },
    });
    const user = openProfile();

    await screen.findByLabelText('PIN code');
    // The second "Email (optional)" is the parent's.
    const parentEmail = screen.getAllByLabelText('Email (optional)')[1] as HTMLElement;
    expect(parentEmail).toHaveValue('anita@example.com');
    await user.clear(parentEmail);
    await user.click(screen.getByRole('button', { name: 'Save contact details' }));

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(parentEmail).toBeInvalid();
  });

  it('shows the photo from memory, and sends a new one as a file', async () => {
    const url = `/files/students/${STUDENT_ID}/photo?v=1`;
    api.on(`GET ${url}`, { data: {} });
    api.on('PUT /me/photo', { data: makeProfile({ photo: { url, width: 640, height: 640 } }) });
    api.on('DELETE /me/photo', { data: makeProfile() });
    const user = openProfile();

    await screen.findByRole('button', { name: 'Add a photo' });
    const picker = document.querySelector<HTMLInputElement>('input[type="file"]')!;

    // A photo over the limit is refused before anything is sent.
    const large = new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'large.jpg', {
      type: 'image/jpeg',
    });
    await user.upload(picker, large);
    expect(await screen.findByRole('alert')).toHaveTextContent('larger than 5 MB');
    expect(api.callsTo('PUT /me/photo')).toHaveLength(0);

    await user.upload(picker, new File(['photo'], 'meera.jpg', { type: 'image/jpeg' }));
    const photo = await screen.findByRole('img', { name: 'Photo of Meera Sharma' });
    expect(photo.getAttribute('src')).toMatch(/^blob:/);
    expect(api.callsTo(`GET ${url}`)[0]?.headers.Authorization).toBe('Bearer token-1');

    await user.click(screen.getByRole('button', { name: 'Remove photo' }));
    expect(await screen.findByRole('button', { name: 'Add a photo' })).toBeInTheDocument();
    expect(api.callsTo('DELETE /me/photo')).toHaveLength(1);
  });

  it('offers another try when the profile cannot load', async () => {
    api.on('GET /me/profile', {
      status: 500,
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong.' },
    });
    renderRoutes(
      [{ path: '/student/profile', element: <StudentProfilePage /> }],
      '/student/profile',
    );

    expect(await screen.findByText('Your profile could not load')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
