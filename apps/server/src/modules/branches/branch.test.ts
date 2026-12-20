import { existsSync } from 'node:fs';
import path from 'node:path';
import type { Express } from 'express';
import sharp from 'sharp';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AdminBranch, BranchCity, PublicBranch, PublicStats } from '@study-shack/shared';
import { createApp } from '../../app.js';
import { publicStorageDir } from '../../lib/files.js';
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
import { resetStatsCache } from '../public/public.service.js';
import { UserModel } from '../users/user.model.js';
import { BranchModel } from './branch.model.js';
import { slugify } from './branch.service.js';

let app: Express;

beforeAll(async () => {
  await startTestDatabase();
  // Wait for the 2dsphere index: $geoNear cannot run until it exists.
  await BranchModel.init();
  app = createApp();
});

afterAll(async () => {
  await stopTestDatabase();
});

beforeEach(async () => {
  await Promise.all([
    BranchModel.deleteMany({}),
    UserModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
  ]);
  resetStatsCache();
});

// Real places around Chandigarh, with their straight-line distance from Sector 17.
const SECTOR_17 = { lat: 30.7412, lng: 76.7824 };
const MOHALI_PHASE_7 = { lat: 30.709, lng: 76.717 }; // about 7 km
const PANCHKULA_SECTOR_11 = { lat: 30.6862, lng: 76.853 }; // about 9 km
const KHARAR = { lat: 30.746, lng: 76.646 }; // about 13 km
const AMBALA = { lat: 30.3782, lng: 76.7767 }; // about 40 km
const LUDHIANA = { lat: 30.901, lng: 75.8573 }; // about 90 km

const nearby = (query: Record<string, string | number>) =>
  request(app).get('/api/v1/branches/nearby').query(query);

const validBranch = {
  name: 'Sector 35',
  description: 'Bright rooms above the market.',
  headTeacherName: 'Asha Rao',
  timingsText: 'Mon to Sat, 3 pm to 8 pm',
  address: {
    line1: 'SCO 12, first floor',
    area: 'Sector 35-C',
    city: 'Chandigarh',
    state: 'Chandigarh',
    pincode: '160022',
  },
  location: { lat: 30.7225, lng: 76.7603 },
  phone: '+91 98765 43210',
  whatsapp: '',
  email: '',
  isActive: true,
};

describe('near me', () => {
  beforeEach(async () => {
    // Created far-to-near on purpose, so the order in the answer cannot be the insert order.
    await createBranch({ name: 'Ludhiana', at: LUDHIANA, city: 'Ludhiana' });
    await createBranch({ name: 'Ambala', at: AMBALA, city: 'Ambala' });
    await createBranch({ name: 'Kharar, closed', at: KHARAR, city: 'Kharar', isActive: false });
    await createBranch({ name: 'Panchkula 11', at: PANCHKULA_SECTOR_11, city: 'Panchkula' });
    await createBranch({ name: 'Mohali 7', at: MOHALI_PHASE_7, city: 'Mohali' });
    await createBranch({ name: 'Sector 17', at: SECTOR_17 });
  });

  it('returns only active branches inside the radius, nearest first', async () => {
    const res = await nearby({ ...SECTOR_17, radiusKm: 30 });
    const branches = (res.body as Envelope<PublicBranch[]>).data ?? [];

    expect(res.status).toBe(200);
    expect(branches.map((branch) => branch.name)).toEqual([
      'Sector 17',
      'Mohali 7',
      'Panchkula 11',
    ]);
    const distances = branches.map((branch) => branch.distanceKm ?? -1);
    expect(distances[0]).toBe(0);
    expect(distances[1]).toBeGreaterThan(6);
    expect(distances[1]).toBeLessThan(8);
    expect(distances[2]).toBeGreaterThan(8);
    expect(distances[2]).toBeLessThan(10.5);
  });

  it('narrows with the radius', async () => {
    const five = (await nearby({ ...SECTOR_17, radiusKm: 5 })).body as Envelope<PublicBranch[]>;
    expect(five.data?.map((branch) => branch.name)).toEqual(['Sector 17']);

    const ten = (await nearby({ ...SECTOR_17, radiusKm: 8 })).body as Envelope<PublicBranch[]>;
    expect(ten.data?.map((branch) => branch.name)).toEqual(['Sector 17', 'Mohali 7']);
  });

  it('uses 30 km when no radius is given, and refuses more than 30', async () => {
    const byDefault = (await nearby(SECTOR_17)).body as Envelope<PublicBranch[]>;
    expect(byDefault.data).toHaveLength(3);

    const tooFar = await nearby({ ...SECTOR_17, radiusKm: 31 });
    expect(tooFar.status).toBe(400);
    expect((tooFar.body as Envelope).error?.fields).toHaveProperty('radiusKm');
  });

  it('gives latitude and longitude back as named fields, not swapped', async () => {
    const res = (await nearby({ ...SECTOR_17, radiusKm: 1 })).body as Envelope<PublicBranch[]>;
    expect(res.data?.[0]?.location).toEqual(SECTOR_17);
  });

  it('needs both coordinates', async () => {
    const res = await nearby({ lat: SECTOR_17.lat });
    expect(res.status).toBe(400);
    expect((res.body as Envelope).error?.fields).toHaveProperty('lng');
  });
});

describe('browsing branches', () => {
  beforeEach(async () => {
    await createBranch({ name: 'Sector 17', slug: 'sector-17-chandigarh' });
    await createBranch({ name: 'Sector 35', slug: 'sector-35-chandigarh' });
    await createBranch({
      name: 'Phase 7',
      slug: 'phase-7-mohali',
      city: 'Mohali',
      at: MOHALI_PHASE_7,
    });
    await createBranch({ name: 'Old branch', slug: 'old-ambala', city: 'Ambala', isActive: false });
  });

  it('lists active branches, with the total', async () => {
    const res = await request(app).get('/api/v1/branches');
    const body = res.body as Envelope<PublicBranch[]>;
    expect(body.data?.map((branch) => branch.name)).toEqual(['Sector 17', 'Sector 35', 'Phase 7']);
    expect(body.meta).toEqual({ page: 1, limit: 20, total: 3 });
  });

  it('filters by city, whatever the capital letters', async () => {
    const res = await request(app).get('/api/v1/branches').query({ city: 'chandigarh' });
    const body = res.body as Envelope<PublicBranch[]>;
    expect(body.data?.map((branch) => branch.name)).toEqual(['Sector 17', 'Sector 35']);
    expect(body.meta?.total).toBe(2);
  });

  it('lists only the cities that have an active branch', async () => {
    const res = await request(app).get('/api/v1/branches/cities');
    expect((res.body as Envelope<BranchCity[]>).data).toEqual([
      { city: 'Chandigarh', count: 2 },
      { city: 'Mohali', count: 1 },
    ]);
  });

  it('shows one branch by its slug, and hides an inactive one', async () => {
    const found = await request(app).get('/api/v1/branches/phase-7-mohali');
    expect((found.body as Envelope<PublicBranch>).data).toMatchObject({
      name: 'Phase 7',
      location: MOHALI_PHASE_7,
      courses: [],
    });

    const hidden = await request(app).get('/api/v1/branches/old-ambala');
    expect(hidden.status).toBe(404);
    expect((hidden.body as Envelope).error?.code).toBe('BRANCH_NOT_FOUND');
  });

  it('counts branches, cities and students for the public pages', async () => {
    await createUser({ role: 'student', status: 'active' });
    await createUser({ role: 'student', status: 'pending' });
    const res = await request(app).get('/api/v1/public/stats');
    expect((res.body as Envelope<PublicStats>).data).toEqual({
      branches: 3,
      cities: 2,
      students: 1,
      courses: 0,
    });
  });
});

describe('the admin manages branches', () => {
  it('lets only the admin in', async () => {
    const student = await createUser({ role: 'student' });
    const { accessToken } = await signIn(app, student.username);

    const guest = await request(app).post('/api/v1/admin/branches').send(validBranch);
    expect(guest.status).toBe(401);

    const asStudent = await request(app)
      .post('/api/v1/admin/branches')
      .set(bearer(accessToken))
      .send(validBranch);
    expect(asStudent.status).toBe(403);
    expect(await BranchModel.countDocuments()).toBe(0);
  });

  it('creates a branch from a dropped pin, and writes it to the audit log', async () => {
    const token = await adminToken(app);
    const res = await request(app)
      .post('/api/v1/admin/branches')
      .set(bearer(token))
      .send(validBranch);
    const branch = (res.body as Envelope<AdminBranch>).data;

    expect(res.status).toBe(201);
    expect(branch).toMatchObject({
      slug: 'sector-35-chandigarh',
      location: { lat: 30.7225, lng: 76.7603 },
      phone: '9876543210',
      whatsapp: null,
      isActive: true,
    });
    // Stored in GeoJSON order: longitude first.
    const stored = await BranchModel.findOne({ slug: 'sector-35-chandigarh' }).lean();
    expect(stored?.location.coordinates).toEqual([76.7603, 30.7225]);
    expect(stored?.cityKey).toBe('chandigarh');

    const audit = await AuditLogModel.findOne({ action: 'branch.created' }).lean();
    expect(audit?.summary).toBe('Added the branch "Sector 35" in Chandigarh.');

    // It shows on the public site straight away.
    const found = await nearby({ lat: 30.7225, lng: 76.7603, radiusKm: 1 });
    expect((found.body as Envelope<PublicBranch[]>).data).toHaveLength(1);
  });

  it('gives a second branch with the same name its own address', async () => {
    const token = await adminToken(app);
    const post = () =>
      request(app).post('/api/v1/admin/branches').set(bearer(token)).send(validBranch);
    const first = (await post()).body as Envelope<AdminBranch>;
    const second = (await post()).body as Envelope<AdminBranch>;
    expect(first.data?.slug).toBe('sector-35-chandigarh');
    expect(second.data?.slug).toBe('sector-35-chandigarh-2');
  });

  it('refuses a pin outside India, such as swapped coordinates', async () => {
    const token = await adminToken(app);
    const res = await request(app)
      .post('/api/v1/admin/branches')
      .set(bearer(token))
      .send({ ...validBranch, location: { lat: 76.7603, lng: 30.7225 } });
    expect(res.status).toBe(400);
    expect((res.body as Envelope).error?.fields?.location?.[0]).toMatch(/outside India/);
  });

  it('explains each invalid field', async () => {
    const token = await adminToken(app);
    const res = await request(app)
      .post('/api/v1/admin/branches')
      .set(bearer(token))
      .send({
        ...validBranch,
        name: '',
        phone: '12345',
        address: { ...validBranch.address, pincode: '1600' },
      });
    expect((res.body as Envelope).error?.fields).toMatchObject({
      name: ['Use at least 2 characters.'],
      phone: ['Enter a 10-digit mobile number, or a landline with its STD code.'],
      'address.pincode': ['Enter a 6-digit PIN code.'],
    });
  });

  it('edits a branch but keeps its address on the website', async () => {
    const token = await adminToken(app);
    const branch = await createBranch({ slug: 'sector-17-chandigarh' });
    const res = await request(app)
      .patch(`/api/v1/admin/branches/${branch.id}`)
      .set(bearer(token))
      .send({ ...validBranch, name: 'Sector 35 (new building)', isActive: false });
    const updated = (res.body as Envelope<AdminBranch>).data;

    expect(updated).toMatchObject({
      name: 'Sector 35 (new building)',
      slug: 'sector-17-chandigarh',
      isActive: false,
    });
    // Switched off, so visitors no longer see it.
    expect((await request(app).get('/api/v1/branches/sector-17-chandigarh')).status).toBe(404);
    expect(await AuditLogModel.countDocuments({ action: 'branch.updated' })).toBe(1);
  });

  it('searches the admin list by name, area or city, and includes inactive branches', async () => {
    const token = await adminToken(app);
    await createBranch({ name: 'Sector 17' });
    await createBranch({ name: 'Phase 7', city: 'Mohali', isActive: false });
    const res = await request(app)
      .get('/api/v1/admin/branches')
      .query({ q: 'mohali' })
      .set(bearer(token));
    const body = res.body as Envelope<AdminBranch[]>;
    expect(body.data?.map((branch) => branch.name)).toEqual(['Phase 7']);
    expect(body.data?.[0]?.isActive).toBe(false);
  });

  it('deletes a branch', async () => {
    const token = await adminToken(app);
    const branch = await createBranch({ name: 'Sector 17' });
    const res = await request(app).delete(`/api/v1/admin/branches/${branch.id}`).set(bearer(token));
    expect(res.status).toBe(200);
    expect(await BranchModel.countDocuments()).toBe(0);
    expect((await AuditLogModel.findOne({ action: 'branch.deleted' }).lean())?.summary).toBe(
      'Deleted the branch "Sector 17" in Chandigarh.',
    );

    const again = await request(app)
      .delete(`/api/v1/admin/branches/${branch.id}`)
      .set(bearer(token));
    expect(again.status).toBe(404);
  });
});

describe('branch photos', () => {
  // A real photo, bigger than the 1600 px limit.
  const bigPhoto = () =>
    sharp({ create: { width: 2400, height: 1200, channels: 3, background: '#a77bf3' } })
      .jpeg()
      .toBuffer();

  const upload = (token: string, id: string, files: Array<{ data: Buffer; name: string }>) => {
    const req = request(app).post(`/api/v1/admin/branches/${id}/photos`).set(bearer(token));
    for (const file of files) req.attach('photos', file.data, file.name);
    return req;
  };

  it('re-encodes an upload as WebP of at most 1600 px and serves it', async () => {
    const token = await adminToken(app);
    const branch = await createBranch();
    const res = await upload(token, branch.id, [{ data: await bigPhoto(), name: 'room.jpg' }]);
    const photo = (res.body as Envelope<AdminBranch>).data?.photos[0];

    expect(res.status).toBe(201);
    expect(photo).toMatchObject({ width: 1600, height: 800 });
    expect(photo?.key).toMatch(/^branches\/[\w-]+\.webp$/);
    expect(existsSync(path.join(publicStorageDir(), photo?.key ?? ''))).toBe(true);

    const served = await request(app).get(photo?.url ?? '');
    expect(served.status).toBe(200);
    expect(served.headers['content-type']).toBe('image/webp');
    const meta = await sharp(served.body as Buffer).metadata();
    expect(meta.format).toBe('webp');
  });

  it('refuses a file that is not really an image, and saves nothing', async () => {
    const token = await adminToken(app);
    const branch = await createBranch();
    const res = await upload(token, branch.id, [
      { data: await bigPhoto(), name: 'room.jpg' },
      { data: Buffer.from('<script>alert(1)</script>'), name: 'photo.png' },
    ]);
    expect(res.status).toBe(400);
    expect((res.body as Envelope).error?.code).toBe('INVALID_IMAGE');
    expect((await BranchModel.findById(branch.id).lean())?.photos).toHaveLength(0);
  });

  it('keeps a branch to 8 photos', async () => {
    const token = await adminToken(app);
    const photos = Array.from({ length: 7 }, (_, index) => ({
      key: `branches/existing-${index}.webp`,
      width: 10,
      height: 10,
    }));
    const branch = await createBranch({ photos });
    const small = await sharp({
      create: { width: 20, height: 20, channels: 3, background: '#cee286' },
    })
      .png()
      .toBuffer();
    const res = await upload(token, branch.id, [
      { data: small, name: 'a.png' },
      { data: small, name: 'b.png' },
    ]);
    expect(res.status).toBe(400);
    expect((res.body as Envelope).error?.code).toBe('TOO_MANY_PHOTOS');
  });

  it('removes a photo and its file', async () => {
    const token = await adminToken(app);
    const branch = await createBranch();
    const uploaded = await upload(token, branch.id, [{ data: await bigPhoto(), name: 'room.jpg' }]);
    const photo = (uploaded.body as Envelope<AdminBranch>).data?.photos[0];
    const fileName = photo?.key.replace('branches/', '') ?? '';

    const res = await request(app)
      .delete(`/api/v1/admin/branches/${branch.id}/photos/${fileName}`)
      .set(bearer(token));
    expect((res.body as Envelope<AdminBranch>).data?.photos).toEqual([]);
    expect(existsSync(path.join(publicStorageDir(), photo?.key ?? ''))).toBe(false);
    expect((await request(app).get(photo?.url ?? '')).status).toBe(404);
  });

  it('is for the admin only', async () => {
    const branch = await createBranch();
    const res = await request(app)
      .post(`/api/v1/admin/branches/${branch.id}/photos`)
      .attach('photos', await bigPhoto(), 'room.jpg');
    expect(res.status).toBe(401);
  });
});

describe('slugs', () => {
  it('keeps letters, digits and single dashes', () => {
    expect(slugify('  Sector 17-C,  Chandigarh! ')).toBe('sector-17-c-chandigarh');
    expect(slugify('Phase 3B2 (Mohali)')).toBe('phase-3b2-mohali');
  });
});
