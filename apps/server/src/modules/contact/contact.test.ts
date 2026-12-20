import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type {
  AcademySettings,
  ContactMessage as ContactMessageView,
  GeocodeResult,
} from '@study-shack/shared';
import { createApp } from '../../app.js';
import { JobModel } from '../../jobs/job.model.js';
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
import { GeocodeCacheModel } from '../geocode/geocode-cache.model.js';
import { createGeocoder } from '../geocode/geocode.service.js';
import { SettingsModel } from '../settings/settings.model.js';
import { UserModel } from '../users/user.model.js';
import { ContactMessageModel } from './contact-message.model.js';

let app: Express;

// A stand-in for Nominatim. It remembers every call it gets.
const geocoderCalls: Array<{ url: URL; userAgent: string | null; at: number }> = [];
let geocoderReply: () => Response = () => Response.json([]);
const fakeFetch = ((input: Parameters<typeof fetch>[0], init?: RequestInit) => {
  geocoderCalls.push({
    url: new URL(input instanceof Request ? input.url : String(input)),
    userAgent: new Headers(init?.headers).get('User-Agent'),
    at: Date.now(),
  });
  return Promise.resolve(geocoderReply());
}) as typeof fetch;

beforeAll(async () => {
  await startTestDatabase();
  app = createApp({ geocoder: createGeocoder({ fetchImpl: fakeFetch, minGapMs: 150 }) });
});

afterAll(async () => {
  await stopTestDatabase();
});

beforeEach(async () => {
  await Promise.all([
    ContactMessageModel.deleteMany({}),
    BranchModel.deleteMany({}),
    UserModel.deleteMany({}),
    JobModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
    GeocodeCacheModel.deleteMany({}),
    SettingsModel.deleteMany({}),
  ]);
  geocoderCalls.length = 0;
  geocoderReply = () => Response.json([]);
});

const validMessage = {
  name: 'Meera Gupta',
  phone: '98765 43210',
  email: 'Meera@Example.com',
  branchId: '',
  subject: 'Admission for class 9',
  message: 'Do you have seats for class 9 maths this term?\nWe live near Sector 35.',
  website: '',
};

const send = (body: Record<string, unknown>) => request(app).post('/api/v1/contact').send(body);

describe('the Contact us form', () => {
  it('saves the message and queues an email to the sender and to the admin', async () => {
    await createUser({ role: 'admin', email: 'teacher@example.com' });
    const branch = await createBranch({ name: 'Sector 35' });

    const res = await send({ ...validMessage, branchId: branch.id });
    expect(res.status).toBe(201);

    const saved = await ContactMessageModel.findOne().lean();
    expect(saved).toMatchObject({
      name: 'Meera Gupta',
      phone: '9876543210',
      email: 'meera@example.com',
      status: 'new',
    });
    expect(String(saved?.branchId)).toBe(branch.id);

    const jobs = await JobModel.find().lean();
    const byRecipient = new Map(
      jobs.map((job) => {
        const payload = job.payload as { to: string[]; subject: string; text: string };
        return [payload.to[0], payload];
      }),
    );
    expect(byRecipient.get('meera@example.com')?.subject).toBe('We got your message');
    const toAdmin = byRecipient.get('teacher@example.com');
    expect(toAdmin?.subject).toBe('New message: Admission for class 9');
    expect(toAdmin?.text).toContain('Branch: Sector 35');
    expect(toAdmin?.text).toContain('http://localhost:5173/admin/messages');
  });

  it('never treats what a visitor typed as HTML in the email', async () => {
    await createUser({ role: 'admin', email: 'teacher@example.com' });
    await send({ ...validMessage, message: 'Hello <img src=x onerror=alert(1)> there' });
    const jobs = await JobModel.find().lean();
    const html = jobs.map((job) => (job.payload as { html: string }).html).join('');
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
  });

  it('quietly drops a message that filled in the hidden field', async () => {
    const res = await send({ ...validMessage, website: 'https://spam.example' });
    expect(res.status).toBe(201);
    expect(await ContactMessageModel.countDocuments()).toBe(0);
    expect(await JobModel.countDocuments()).toBe(0);
  });

  it('explains each invalid field and saves nothing', async () => {
    const res = await send({
      ...validMessage,
      name: 'M',
      phone: '123',
      email: 'nope',
      message: 'Hi',
    });
    expect(res.status).toBe(400);
    expect((res.body as Envelope).error?.fields).toMatchObject({
      name: ['Use at least 2 characters.'],
      phone: ['Enter a 10-digit mobile number, or a landline with its STD code.'],
      email: ['Enter an email address, like name@example.com.'],
      message: ['Tell us a little more, in at least 10 characters.'],
    });
    expect(await ContactMessageModel.countDocuments()).toBe(0);
  });

  it('refuses a branch that is not on the list', async () => {
    const closed = await createBranch({ isActive: false });
    const res = await send({ ...validMessage, branchId: closed.id });
    expect(res.status).toBe(400);
    expect((res.body as Envelope).error?.fields).toHaveProperty('branchId');
  });
});

describe("the admin's Messages screen", () => {
  it('is for the admin only', async () => {
    const student = await createUser({ role: 'student' });
    const { accessToken } = await signIn(app, student.username);
    expect((await request(app).get('/api/v1/admin/contact-messages')).status).toBe(401);
    expect(
      (await request(app).get('/api/v1/admin/contact-messages').set(bearer(accessToken))).status,
    ).toBe(403);
  });

  it('lists messages newest first, and filters by status', async () => {
    const token = await adminToken(app);
    await send({ ...validMessage, subject: 'First question' });
    await send({ ...validMessage, subject: 'Second question' });
    await ContactMessageModel.updateOne({ subject: 'First question' }, { status: 'closed' });

    const all = (await request(app).get('/api/v1/admin/contact-messages').set(bearer(token)))
      .body as Envelope<ContactMessageView[]>;
    expect(all.data?.map((message) => message.subject)).toEqual([
      'Second question',
      'First question',
    ]);
    expect(all.meta?.total).toBe(2);

    const fresh = (
      await request(app)
        .get('/api/v1/admin/contact-messages')
        .query({ status: 'new' })
        .set(bearer(token))
    ).body as Envelope<ContactMessageView[]>;
    expect(fresh.data?.map((message) => message.subject)).toEqual(['Second question']);
  });

  it('sets the status and a private note, and records it', async () => {
    const token = await adminToken(app);
    await send(validMessage);
    const message = await ContactMessageModel.findOne();

    const res = await request(app)
      .patch(`/api/v1/admin/contact-messages/${message?.id as string}`)
      .set(bearer(token))
      .send({ status: 'closed', adminNote: 'Called her on Monday.' });
    expect((res.body as Envelope<ContactMessageView>).data).toMatchObject({
      status: 'closed',
      adminNote: 'Called her on Monday.',
    });
    expect(
      (await AuditLogModel.findOne({ action: 'contact_message.updated' }).lean())?.summary,
    ).toBe('Marked the message from Meera Gupta as closed.');

    const empty = await request(app)
      .patch(`/api/v1/admin/contact-messages/${message?.id as string}`)
      .set(bearer(token))
      .send({});
    expect(empty.status).toBe(400);
  });

  it('replies by email through the queue and marks the message as replied', async () => {
    const admin = await createUser({ role: 'admin', name: 'Asha Rao' });
    const { accessToken } = await signIn(app, admin.username);
    await send(validMessage);
    await JobModel.deleteMany({});
    const message = await ContactMessageModel.findOne();

    const res = await request(app)
      .post(`/api/v1/admin/contact-messages/${message?.id as string}/reply`)
      .set(bearer(accessToken))
      .send({ body: 'Yes, we have seats.\nPlease visit the Sector 35 branch this week.' });
    const view = (res.body as Envelope<ContactMessageView>).data;

    expect(view?.status).toBe('replied');
    expect(view?.replies).toHaveLength(1);
    expect(view?.replies[0]).toMatchObject({ sentByName: 'Asha Rao' });

    const job = await JobModel.findOne().lean();
    const payload = job?.payload as { to: string[]; subject: string; text: string };
    expect(payload.to).toEqual(['meera@example.com']);
    expect(payload.subject).toBe('Re: Admission for class 9');
    expect(payload.text).toContain('Please visit the Sector 35 branch this week.');
    expect(payload.text).toContain('Do you have seats for class 9 maths this term?');
    expect(await AuditLogModel.countDocuments({ action: 'contact_message.replied' })).toBe(1);
  });

  it('answers 404 for a message that does not exist', async () => {
    const token = await adminToken(app);
    const res = await request(app)
      .post('/api/v1/admin/contact-messages/aaaaaaaaaaaaaaaaaaaaaaaa/reply')
      .set(bearer(token))
      .send({ body: 'A reply that is long enough.' });
    expect(res.status).toBe(404);
  });
});

describe('the place search (geocoder)', () => {
  const sector35 = [
    { display_name: 'Sector 35, Chandigarh, 160022, India', lat: '30.7225', lon: '76.7603' },
  ];
  const search = (q: string) => request(app).get('/api/v1/geocode').query({ q });

  it('returns named latitude and longitude, and identifies the app to Nominatim', async () => {
    geocoderReply = () => Response.json(sector35);
    const res = await search('Sector 35 Chandigarh');

    expect((res.body as Envelope<GeocodeResult[]>).data).toEqual([
      { label: 'Sector 35, Chandigarh, 160022, India', lat: 30.7225, lng: 76.7603 },
    ]);
    expect(geocoderCalls).toHaveLength(1);
    expect(geocoderCalls[0]?.userAgent).toMatch(/TheStudyShack/);
    expect(geocoderCalls[0]?.url.searchParams.get('countrycodes')).toBe('in');
    expect(geocoderCalls[0]?.url.searchParams.get('q')).toBe('sector 35 chandigarh');
  });

  it('answers a repeated search from the cache', async () => {
    geocoderReply = () => Response.json(sector35);
    await search('Sector 35 Chandigarh');
    const again = await search('  sector 35   CHANDIGARH ');

    expect((again.body as Envelope<GeocodeResult[]>).data).toHaveLength(1);
    expect(geocoderCalls).toHaveLength(1);
  });

  it('spaces its requests out, however many arrive together', async () => {
    geocoderReply = () => Response.json(sector35);
    await Promise.all([search('160017'), search('160022'), search('160036')]);

    expect(geocoderCalls).toHaveLength(3);
    const gaps = geocoderCalls
      .slice(1)
      .map((call, index) => call.at - (geocoderCalls[index]?.at ?? 0));
    // The test geocoder waits 150 ms between requests (the real one waits 1.1 s).
    for (const gap of gaps) expect(gap).toBeGreaterThanOrEqual(140);
  });

  it('says so when the service is down, and does not cache the failure', async () => {
    geocoderReply = () => new Response('Service unavailable', { status: 503 });
    const res = await search('Manimajra');
    expect(res.status).toBe(502);
    expect((res.body as Envelope).error?.code).toBe('GEOCODER_UNAVAILABLE');

    geocoderReply = () => Response.json(sector35);
    expect((await search('Manimajra')).status).toBe(200);
    expect(geocoderCalls).toHaveLength(2);
  });

  it('needs at least 3 characters, and does not call the service for less', async () => {
    const res = await search('ab');
    expect(res.status).toBe(400);
    expect(geocoderCalls).toHaveLength(0);
  });
});

describe('academy settings', () => {
  it('starts with defaults that the public pages can read', async () => {
    const res = await request(app).get('/api/v1/public/academy');
    expect((res.body as Envelope<AcademySettings>).data).toEqual({
      academyName: 'The Study Shack',
      contact: { phone: null, email: null, address: '' },
      appointments: { slotMinutes: 30, bookingWindowDays: 30, minNoticeHours: 12 },
    });
  });

  it('lets the admin change them, and records it', async () => {
    const token = await adminToken(app);
    const res = await request(app)
      .put('/api/v1/admin/settings')
      .set(bearer(token))
      .send({
        academyName: 'The Study Shack',
        contact: { phone: '0172 2700000', email: 'Hello@StudyShack.example', address: 'Sector 17' },
      });
    expect((res.body as Envelope<AcademySettings>).data?.contact).toEqual({
      phone: '01722700000',
      email: 'hello@studyshack.example',
      address: 'Sector 17',
    });

    const seen = await request(app).get('/api/v1/public/academy');
    expect((seen.body as Envelope<AcademySettings>).data?.contact.phone).toBe('01722700000');
    expect(await SettingsModel.countDocuments()).toBe(1);
    expect(await AuditLogModel.countDocuments({ action: 'settings.updated' })).toBe(1);
  });

  it('is changed by the admin only', async () => {
    const student = await createUser({ role: 'student' });
    const { accessToken } = await signIn(app, student.username);
    const res = await request(app)
      .put('/api/v1/admin/settings')
      .set(bearer(accessToken))
      .send({ academyName: 'Hacked', contact: { phone: '', email: '', address: '' } });
    expect(res.status).toBe(403);
  });
});
