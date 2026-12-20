import { existsSync } from 'node:fs';
import path from 'node:path';
import type { Express } from 'express';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  AdminCourse,
  BranchDetail,
  CourseSummary,
  Material,
  PublicStats,
} from '@study-shack/shared';
import { createApp } from '../../app.js';
import { privateStorageDir, publicStorageDir } from '../../lib/files.js';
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
import { resetStatsCache } from '../public/public.service.js';
import { UserModel } from '../users/user.model.js';
import { CourseModel } from './course.model.js';
import { MaterialModel } from './material.model.js';

let app: Express;

beforeAll(async () => {
  await startTestDatabase();
  // Wait for the unique index on the course name: the duplicate tests depend on it.
  await Promise.all([CourseModel.init(), BranchModel.init()]);
  app = createApp();
});

afterAll(async () => {
  await stopTestDatabase();
});

beforeEach(async () => {
  await Promise.all([
    CourseModel.deleteMany({}),
    MaterialModel.deleteMany({}),
    BranchModel.deleteMany({}),
    UserModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
  ]);
  resetStatsCache();
});

const maths = { board: 'CBSE', classLevel: '10', subject: 'Mathematics', description: '' };

const addCourse = (token: string, body: Record<string, unknown>) =>
  request(app).post('/api/v1/admin/courses').set(bearer(token)).send(body);

async function courseFor(
  token: string,
  body: Record<string, unknown> = maths,
): Promise<AdminCourse> {
  const res = await addCourse(token, body);
  const course = (res.body as Envelope<AdminCourse>).data;
  if (res.status !== 201 || !course) {
    throw new Error(`Could not add a course in a test: ${JSON.stringify(res.body)}`);
  }
  return course;
}

const studentToken = async (): Promise<string> =>
  (await signIn(app, (await createUser()).username)).accessToken;

describe('adding a course', () => {
  it('builds the name from the board, the class and the subject', async () => {
    const token = await adminToken(app);
    const branch = await createBranch({ name: 'Sector 17' });
    const res = await addCourse(token, {
      board: '  cbse ',
      classLevel: '10',
      subject: 'Social   Science',
      description: 'History, geography and civics.',
      branchIds: [branch.id, branch.id],
    });

    expect(res.status).toBe(201);
    expect((res.body as Envelope<AdminCourse>).data).toMatchObject({
      // Spaces are tidied; the board is kept as typed.
      name: 'cbse-10-Social Science',
      board: 'cbse',
      classLevel: '10',
      subject: 'Social Science',
      status: 'active',
      materialCount: 0,
      // The same branch twice counts once.
      branches: [{ id: branch.id, name: 'Sector 17', city: 'Chandigarh', isActive: true }],
    });
    const audit = await AuditLogModel.findOne({ action: 'course.created' }).lean();
    expect(audit?.summary).toBe('Added the course cbse-10-Social Science.');
  });

  it('rejects a duplicate name, whatever its case', async () => {
    const token = await adminToken(app);
    await courseFor(token);

    const res = await addCourse(token, { ...maths, board: 'cbse', subject: 'MATHEMATICS' });

    expect(res.status).toBe(409);
    const error = (res.body as Envelope).error;
    expect(error?.code).toBe('COURSE_EXISTS');
    expect(error?.fields?.subject?.[0]).toContain('cbse-10-MATHEMATICS');
    expect(await CourseModel.countDocuments()).toBe(1);
  });

  it('lets only one of two identical requests through at the same moment', async () => {
    const token = await adminToken(app);
    const results = await Promise.all([
      addCourse(token, maths),
      addCourse(token, { ...maths, board: 'Cbse' }),
      addCourse(token, { ...maths, subject: 'mathematics' }),
    ]);

    expect(results.map((res) => res.status).sort()).toEqual([201, 409, 409]);
    expect(await CourseModel.countDocuments()).toBe(1);
  });

  it('is stopped by the database itself, not only by the check before saving', async () => {
    const fields = { ...maths, name: 'CBSE-10-Mathematics', nameKey: 'cbse-10-mathematics' };
    await CourseModel.create(fields);
    await expect(
      CourseModel.create({ ...fields, name: 'cbse-10-mathematics' }),
    ).rejects.toMatchObject({ code: 11000 });
  });

  it('refuses parts that would make the name unclear', async () => {
    const token = await adminToken(app);
    const hyphen = await addCourse(token, { ...maths, subject: 'Pre-Calculus' });
    expect(hyphen.status).toBe(400);
    expect((hyphen.body as Envelope).error?.fields?.subject).toBeDefined();

    const badClass = await addCourse(token, { ...maths, classLevel: '13' });
    expect(badClass.status).toBe(400);
    expect((badClass.body as Envelope).error?.fields?.classLevel).toBeDefined();
  });

  it('refuses a branch that does not exist', async () => {
    const token = await adminToken(app);
    const res = await addCourse(token, { ...maths, branchIds: ['64b000000000000000000001'] });
    expect(res.status).toBe(400);
    expect((res.body as Envelope).error?.fields?.branchIds).toBeDefined();
    expect(await CourseModel.countDocuments()).toBe(0);
  });

  it('is for the admin only', async () => {
    expect((await request(app).post('/api/v1/admin/courses').send(maths)).status).toBe(401);
    expect((await addCourse(await studentToken(), maths)).status).toBe(403);
    expect(
      (
        await request(app)
          .get('/api/v1/admin/courses')
          .set(bearer(await studentToken()))
      ).status,
    ).toBe(403);
  });
});

describe('editing, archiving and deleting a course', () => {
  it('renames a course, but not onto another course’s name', async () => {
    const token = await adminToken(app);
    const course = await courseFor(token);
    await courseFor(token, { ...maths, subject: 'Science' });

    const same = await request(app)
      .patch(`/api/v1/admin/courses/${course.id}`)
      .set(bearer(token))
      .send({ ...maths, description: 'Algebra and geometry.' });
    expect(same.status).toBe(200);

    const renamed = await request(app)
      .patch(`/api/v1/admin/courses/${course.id}`)
      .set(bearer(token))
      .send({ ...maths, classLevel: '9' });
    expect((renamed.body as Envelope<AdminCourse>).data?.name).toBe('CBSE-9-Mathematics');
    const audit = await AuditLogModel.findOne({ action: 'course.updated' }).sort({ at: -1 }).lean();
    expect(audit?.summary).toBe('Renamed the course CBSE-10-Mathematics to CBSE-9-Mathematics.');

    const clash = await request(app)
      .patch(`/api/v1/admin/courses/${course.id}`)
      .set(bearer(token))
      .send({ ...maths, subject: 'SCIENCE' });
    expect(clash.status).toBe(409);
    expect((clash.body as Envelope).error?.code).toBe('COURSE_EXISTS');
  });

  it('archives a course once, and brings it back', async () => {
    const token = await adminToken(app);
    const course = await courseFor(token);
    const post = (action: string) =>
      request(app).post(`/api/v1/admin/courses/${course.id}/${action}`).set(bearer(token));

    const archived = await post('archive');
    expect((archived.body as Envelope<AdminCourse>).data?.status).toBe('archived');
    const again = await post('archive');
    expect(again.status).toBe(409);
    expect((again.body as Envelope).error?.code).toBe('INVALID_STATE');

    const restored = await post('restore');
    expect((restored.body as Envelope<AdminCourse>).data?.status).toBe('active');
    expect(await AuditLogModel.countDocuments({ action: /^course\.(archived|restored)$/ })).toBe(2);
  });

  it('lists courses in class order, with filters and the number of material items', async () => {
    const token = await adminToken(app);
    const branch = await createBranch();
    const ten = await courseFor(token, { ...maths, branchIds: [branch.id] });
    await courseFor(token, { ...maths, classLevel: '9' });
    const icse = await courseFor(token, { ...maths, board: 'ICSE', classLevel: '8' });
    await request(app).post(`/api/v1/admin/courses/${icse.id}/archive`).set(bearer(token));
    await MaterialModel.create({ courseId: ten.id, title: 'Chapter 1 notes' });

    const list = async (query: Record<string, string>) =>
      (
        (await request(app).get('/api/v1/admin/courses').set(bearer(token)).query(query))
          .body as Envelope<AdminCourse[]>
      ).data ?? [];

    // Class 9 comes before class 10, which plain text order would get wrong.
    expect((await list({})).map((course) => course.name)).toEqual([
      'CBSE-9-Mathematics',
      'CBSE-10-Mathematics',
      'ICSE-8-Mathematics',
    ]);
    expect((await list({ status: 'archived' })).map((course) => course.name)).toEqual([
      'ICSE-8-Mathematics',
    ]);
    expect((await list({ branchId: branch.id })).map((course) => course.id)).toEqual([ten.id]);
    expect((await list({ q: 'cbse-9' })).map((course) => course.name)).toEqual([
      'CBSE-9-Mathematics',
    ]);
    expect((await list({ board: 'cbse', classLevel: '10' }))[0]).toMatchObject({
      id: ten.id,
      materialCount: 1,
    });
  });

  it('deletes a course with its study material and photos', async () => {
    const token = await adminToken(app);
    const course = await courseFor(token);
    const material = await addMaterial(token, course.id);
    const withPhoto = await uploadImages(token, material.id, [await bigPhoto()]);
    const key = (withPhoto.body as Envelope<Material>).data?.images[0]?.key ?? '';
    expect(existsSync(path.join(privateStorageDir(), 'materials', key))).toBe(true);

    const res = await request(app).delete(`/api/v1/admin/courses/${course.id}`).set(bearer(token));

    expect(res.status).toBe(200);
    expect(await CourseModel.countDocuments()).toBe(0);
    expect(await MaterialModel.countDocuments()).toBe(0);
    expect(existsSync(path.join(privateStorageDir(), 'materials', key))).toBe(false);
    const audit = await AuditLogModel.findOne({ action: 'course.deleted' }).lean();
    expect(audit?.summary).toBe(
      'Deleted the course CBSE-10-Mathematics and its 1 study material item.',
    );
  });
});

describe('courses on the public pages', () => {
  const explore = async (query: Record<string, string> = {}) =>
    (
      (await request(app).get('/api/v1/courses/explore').query(query)).body as Envelope<
        CourseSummary[]
      >
    ).data ?? [];

  it('shows a course only while it is active and taught at a branch on the website', async () => {
    const token = await adminToken(app);
    const open = await createBranch({ name: 'Sector 17' });
    const hidden = await createBranch({ name: 'Sector 35', isActive: false });
    const shown = await courseFor(token, { ...maths, branchIds: [open.id, hidden.id] });
    await courseFor(token, { ...maths, subject: 'Science', branchIds: [hidden.id] });
    await courseFor(token, { ...maths, subject: 'English' });
    const archived = await courseFor(token, { ...maths, subject: 'Hindi', branchIds: [open.id] });
    await request(app).post(`/api/v1/admin/courses/${archived.id}/archive`).set(bearer(token));

    expect(await explore()).toEqual([
      {
        id: shown.id,
        name: 'CBSE-10-Mathematics',
        board: 'CBSE',
        classLevel: '10',
        subject: 'Mathematics',
        // The hidden branch is left out.
        branches: [{ id: open.id, slug: open.slug, name: 'Sector 17', city: 'Chandigarh' }],
      },
    ]);

    const page = await request(app).get(`/api/v1/branches/${open.slug}`);
    expect((page.body as Envelope<BranchDetail>).data?.courses.map((c) => c.name)).toEqual([
      'CBSE-10-Mathematics',
    ]);
    const stats = await request(app).get('/api/v1/public/stats');
    expect((stats.body as Envelope<PublicStats>).data?.courses).toBe(1);
  });

  it('filters by board and class', async () => {
    const token = await adminToken(app);
    const branch = await createBranch();
    const at = { branchIds: [branch.id] };
    await courseFor(token, { ...maths, ...at });
    await courseFor(token, { ...maths, classLevel: '9', ...at });
    await courseFor(token, { ...maths, board: 'ICSE', ...at });

    expect((await explore({ board: 'cbse' })).map((c) => c.name)).toEqual([
      'CBSE-9-Mathematics',
      'CBSE-10-Mathematics',
    ]);
    expect((await explore({ board: 'ICSE', classLevel: '10' })).map((c) => c.name)).toEqual([
      'ICSE-10-Mathematics',
    ]);
    expect(await explore({ classLevel: '12' })).toEqual([]);
  });

  it('stops listing a branch that has been deleted', async () => {
    const token = await adminToken(app);
    const branch = await createBranch();
    const course = await courseFor(token, { ...maths, branchIds: [branch.id] });

    await request(app).delete(`/api/v1/admin/branches/${branch.id}`).set(bearer(token));

    expect((await CourseModel.findById(course.id).lean())?.branchIds).toEqual([]);
    expect(await explore()).toEqual([]);
  });
});

// ---------- Study material ----------

const notes = {
  title: 'Chapter 1: Real numbers',
  description: 'Read pages 1 to 14.\nThen try the worksheet: https://example.com/sheet',
  links: [{ label: 'NCERT chapter', url: 'https://ncert.nic.in/textbook.php' }],
  pinned: false,
};

async function addMaterial(
  token: string,
  courseId: string,
  body: Record<string, unknown> = notes,
): Promise<Material> {
  const res = await request(app)
    .post(`/api/v1/admin/courses/${courseId}/materials`)
    .set(bearer(token))
    .send(body);
  const material = (res.body as Envelope<Material>).data;
  if (res.status !== 201 || !material) {
    throw new Error(`Could not add material in a test: ${JSON.stringify(res.body)}`);
  }
  return material;
}

// A real photo, bigger than the 1600 px limit.
const bigPhoto = (): Promise<Buffer> =>
  sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#a77bf3' } })
    .jpeg()
    .toBuffer();

function uploadImages(token: string, materialId: string, files: Buffer[]) {
  const req = request(app).post(`/api/v1/admin/materials/${materialId}/images`).set(bearer(token));
  files.forEach((file, index) => {
    void req.attach('images', file, `page-${index + 1}.jpg`);
  });
  return req;
}

describe('study material', () => {
  it('keeps text, links and the pinned flag, and lists pinned items first', async () => {
    const token = await adminToken(app);
    const course = await courseFor(token);
    const first = await addMaterial(token, course.id);
    const second = await addMaterial(token, course.id, { ...notes, title: 'Chapter 2' });
    const pinned = await addMaterial(token, course.id, {
      ...notes,
      title: 'Read me first',
      pinned: true,
    });

    expect(first).toMatchObject({
      courseId: course.id,
      title: 'Chapter 1: Real numbers',
      // Line breaks are kept exactly as typed.
      description: notes.description,
      links: notes.links,
      images: [],
      pinned: false,
    });

    const list = await request(app)
      .get(`/api/v1/admin/courses/${course.id}/materials`)
      .set(bearer(token));
    expect((list.body as Envelope<Material[]>).data?.map((item) => item.id)).toEqual([
      pinned.id,
      second.id,
      first.id,
    ]);
    expect((list.body as Envelope).meta?.total).toBe(3);
    expect(await AuditLogModel.countDocuments({ action: 'material.created' })).toBe(3);
  });

  it('accepts only web links', async () => {
    const token = await adminToken(app);
    const course = await courseFor(token);
    const tryLink = (url: string) =>
      request(app)
        .post(`/api/v1/admin/courses/${course.id}/materials`)
        .set(bearer(token))
        .send({ ...notes, links: [{ label: 'Worksheet', url }] });

    for (const url of [
      'javascript:alert(1)',
      'data:text/html,<b>hi</b>',
      'ftp://example.com/a',
      'example.com',
    ]) {
      const res = await tryLink(url);
      expect(res.status, url).toBe(400);
      expect((res.body as Envelope).error?.fields?.['links.0.url'], url).toBeDefined();
    }
    expect((await tryLink('http://example.com/sheet.pdf')).status).toBe(201);
  });

  it('edits and deletes an item', async () => {
    const token = await adminToken(app);
    const course = await courseFor(token);
    const material = await addMaterial(token, course.id);

    const edited = await request(app)
      .patch(`/api/v1/admin/materials/${material.id}`)
      .set(bearer(token))
      .send({ title: 'Chapter 1 (revised)', description: '', links: [], pinned: true });
    expect((edited.body as Envelope<Material>).data).toMatchObject({
      title: 'Chapter 1 (revised)',
      description: '',
      links: [],
      pinned: true,
    });

    const removed = await request(app)
      .delete(`/api/v1/admin/materials/${material.id}`)
      .set(bearer(token));
    expect(removed.status).toBe(200);
    expect(await MaterialModel.countDocuments()).toBe(0);
    const audit = await AuditLogModel.findOne({ action: 'material.deleted' }).lean();
    expect(audit?.summary).toBe(
      'Deleted the study material "Chapter 1 (revised)" from CBSE-10-Mathematics.',
    );
  });

  it('is for the admin only, and needs a real course', async () => {
    const token = await adminToken(app);
    const course = await courseFor(token);
    const student = await studentToken();

    const path404 = '/api/v1/admin/courses/64b000000000000000000001/materials';
    expect((await request(app).post(path404).set(bearer(token)).send(notes)).status).toBe(404);
    expect(
      (
        await request(app)
          .post(`/api/v1/admin/courses/${course.id}/materials`)
          .set(bearer(student))
          .send(notes)
      ).status,
    ).toBe(403);
    expect((await request(app).get(`/api/v1/admin/courses/${course.id}/materials`)).status).toBe(
      401,
    );
  });
});

describe('study material photos', () => {
  async function materialWithPhoto(token: string) {
    const course = await courseFor(token);
    const material = await addMaterial(token, course.id);
    const res = await uploadImages(token, material.id, [await bigPhoto()]);
    const image = (res.body as Envelope<Material>).data?.images[0];
    if (res.status !== 201 || !image) {
      throw new Error(`Could not upload in a test: ${JSON.stringify(res.body)}`);
    }
    return { course, material, image };
  }

  it('re-encodes an upload as WebP of at most 1600 px, away from the public folder', async () => {
    const token = await adminToken(app);
    const { material, image } = await materialWithPhoto(token);

    expect(image).toMatchObject({ width: 1600, height: 800 });
    expect(image.key).toMatch(/^[\w-]+\.webp$/);
    expect(image.url).toBe(`/files/materials/${material.id}/${image.key}`);
    expect(existsSync(path.join(privateStorageDir(), 'materials', image.key))).toBe(true);
    // Nothing reaches the folder that is served to everyone.
    expect(existsSync(path.join(publicStorageDir(), 'materials', image.key))).toBe(false);
    expect((await request(app).get(`/uploads/materials/${image.key}`)).status).toBe(404);
  });

  it('serves a photo only through the route that checks the login', async () => {
    const token = await adminToken(app);
    const { material, image } = await materialWithPhoto(token);
    const url = `/api/v1${image.url}`;

    const served = await request(app).get(url).set(bearer(token)).buffer(true);
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toBe('image/webp');
    expect(served.headers['cache-control']).toBe('private, no-cache');
    const meta = await sharp(served.body as Buffer).metadata();
    expect(meta).toMatchObject({ format: 'webp', width: 1600, height: 800 });

    // No login, and a login that may not see the item.
    expect((await request(app).get(url)).status).toBe(401);
    const student = await request(app)
      .get(url)
      .set(bearer(await studentToken()));
    expect(student.status).toBe(404);
    expect((student.body as Envelope).error?.code).toBe('FILE_NOT_FOUND');

    // The file name must belong to the item in the address.
    const course = await CourseModel.findOne().lean();
    const other = await addMaterial(token, String(course?._id));
    const wrongItem = `/api/v1/files/materials/${other.id}/${image.key}`;
    expect((await request(app).get(wrongItem).set(bearer(token))).status).toBe(404);

    // A file name that tries to climb out of the folder never reaches the disk.
    const climb = `/api/v1/files/materials/${material.id}/..%2F..%2F..%2F.env`;
    expect((await request(app).get(climb).set(bearer(token))).status).toBe(400);
  });

  it('strips the hidden data a camera adds to a photo', async () => {
    const token = await adminToken(app);
    const course = await courseFor(token);
    const material = await addMaterial(token, course.id);
    const withExif = await sharp({
      create: { width: 400, height: 300, channels: 3, background: '#cee286' },
    })
      .withExif({ IFD0: { Copyright: 'Taken at home, 12 Model Town', Artist: 'Asha Rao' } })
      .jpeg()
      .toBuffer();
    expect((await sharp(withExif).metadata()).exif).toBeDefined();

    const res = await uploadImages(token, material.id, [withExif]);
    const image = (res.body as Envelope<Material>).data?.images[0];
    const served = await request(app)
      .get(`/api/v1${image?.url ?? ''}`)
      .set(bearer(token))
      .buffer(true);

    const body = served.body as Buffer;
    expect((await sharp(body).metadata()).exif).toBeUndefined();
    expect(body.includes('Model Town')).toBe(false);
  });

  it('refuses a file that is not an image, and saves none of the batch', async () => {
    const token = await adminToken(app);
    const course = await courseFor(token);
    const material = await addMaterial(token, course.id);

    const res = await uploadImages(token, material.id, [
      await bigPhoto(),
      Buffer.from('<script>alert(1)</script>'),
    ]);

    expect(res.status).toBe(400);
    expect((res.body as Envelope).error?.code).toBe('INVALID_IMAGE');
    expect((await MaterialModel.findById(material.id).lean())?.images).toHaveLength(0);
  });

  it('refuses a photo over 5 MB', async () => {
    const token = await adminToken(app);
    const course = await courseFor(token);
    const material = await addMaterial(token, course.id);

    const res = await uploadImages(token, material.id, [Buffer.alloc(5 * 1024 * 1024 + 1, 1)]);

    expect(res.status).toBe(400);
    expect((res.body as Envelope).error).toMatchObject({
      code: 'UPLOAD_REJECTED',
      message: 'Each photo can be at most 5 MB.',
    });
  });

  it('keeps an item to 10 photos', async () => {
    const token = await adminToken(app);
    const course = await courseFor(token);
    const material = await addMaterial(token, course.id);
    const images = Array.from({ length: 9 }, (_, index) => ({
      key: `materials/existing-photo-${index}.webp`,
      width: 800,
      height: 600,
    }));
    await MaterialModel.updateOne({ _id: material.id }, { $set: { images } });
    const small = await sharp({
      create: { width: 40, height: 30, channels: 3, background: '#d0b8df' },
    })
      .png()
      .toBuffer();

    const tooMany = await uploadImages(token, material.id, [small, small]);
    expect(tooMany.status).toBe(400);
    expect((tooMany.body as Envelope).error?.code).toBe('TOO_MANY_PHOTOS');

    const lastOne = await uploadImages(token, material.id, [small]);
    expect((lastOne.body as Envelope<Material>).data?.images).toHaveLength(10);
  });

  it('removes a photo and its file', async () => {
    const token = await adminToken(app);
    const { material, image } = await materialWithPhoto(token);

    const res = await request(app)
      .delete(`/api/v1/admin/materials/${material.id}/images/${image.key}`)
      .set(bearer(token));

    expect((res.body as Envelope<Material>).data?.images).toEqual([]);
    expect(existsSync(path.join(privateStorageDir(), 'materials', image.key))).toBe(false);
    expect((await request(app).get(`/api/v1${image.url}`).set(bearer(token))).status).toBe(404);
    expect(await AuditLogModel.countDocuments({ action: 'material.photo_removed' })).toBe(1);
  });

  it('lets only the admin add or remove photos', async () => {
    const token = await adminToken(app);
    const { material, image } = await materialWithPhoto(token);
    const student = await studentToken();

    expect((await uploadImages(student, material.id, [await bigPhoto()])).status).toBe(403);
    expect(
      (
        await request(app)
          .delete(`/api/v1/admin/materials/${material.id}/images/${image.key}`)
          .set(bearer(student))
      ).status,
    ).toBe(403);
    expect((await MaterialModel.findById(material.id).lean())?.images).toHaveLength(1);
  });
});
