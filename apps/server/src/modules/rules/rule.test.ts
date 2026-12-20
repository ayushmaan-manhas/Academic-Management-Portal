import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { MyRules, Rule as RuleView } from '@study-shack/shared';
import { createApp } from '../../app.js';
import { JobModel } from '../../jobs/job.model.js';
import { adminToken, bearer, createUser, signIn, type Envelope } from '../../test/factories.js';
import { startTestDatabase, stopTestDatabase } from '../../test/mongo.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { InboxModel, NotificationModel } from '../notifications/notification.model.js';
import { SettingsModel } from '../settings/settings.model.js';
import { UserModel } from '../users/user.model.js';
import { RuleModel } from './rule.model.js';
import type { RuleChange } from './rule.service.js';

let app: Express;
let admin: string;

beforeAll(async () => {
  await startTestDatabase();
  await Promise.all([UserModel.init(), InboxModel.init(), RuleModel.init()]);
  app = createApp();
});

afterAll(async () => {
  await stopTestDatabase();
});

beforeEach(async () => {
  await Promise.all([
    UserModel.deleteMany({}),
    RuleModel.deleteMany({}),
    NotificationModel.deleteMany({}),
    InboxModel.deleteMany({}),
    JobModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
    SettingsModel.deleteMany({}),
  ]);
  admin = await adminToken(app);
});

// ---------- Helpers ----------

async function addRule(
  title: string,
  overrides: Record<string, unknown> = {},
): Promise<RuleChange> {
  const res = await request(app)
    .post('/api/v1/admin/rules')
    .set(bearer(admin))
    .send({ title, body: '', ...overrides });
  expect(res.status).toBe(201);
  return (res.body as Envelope<RuleChange>).data as RuleChange;
}

async function adminList(): Promise<RuleView[]> {
  const res = await request(app).get('/api/v1/admin/rules').set(bearer(admin));
  expect(res.status).toBe(200);
  return (res.body as Envelope<RuleView[]>).data as RuleView[];
}

async function studentToken(name = 'Riya Sharma'): Promise<string> {
  const user = await createUser({ name, status: 'active' });
  return (await signIn(app, user.username)).accessToken;
}

async function studentList(token: string): Promise<MyRules> {
  const res = await request(app).get('/api/v1/me/rules').set(bearer(token));
  expect(res.status).toBe(200);
  return (res.body as Envelope<MyRules>).data as MyRules;
}

const titles = (rules: ReadonlyArray<{ title: string }>): string[] =>
  rules.map((rule) => rule.title);

// ---------- Tests ----------

describe('writing the rules', () => {
  it('adds each new rule to the end of the list', async () => {
    const first = await addRule('Be on time', { body: 'Class starts at the hour.' });
    await addRule('Phones stay in bags');
    await addRule('Homework is due the next class');

    expect(first.rule).toMatchObject({
      title: 'Be on time',
      body: 'Class starts at the hour.',
      isActive: true,
    });
    expect(first.notified).toBe(0);
    expect(titles(await adminList())).toEqual([
      'Be on time',
      'Phones stay in bags',
      'Homework is due the next class',
    ]);
    const summaries = (await AuditLogModel.find({ action: 'rule.created' }).lean()).map(
      (log) => log.summary,
    );
    expect(summaries).toHaveLength(3);
    expect(summaries).toContain('Added the rule "Be on time".');
  });

  it('refuses a rule with no words', async () => {
    const res = await request(app)
      .post('/api/v1/admin/rules')
      .set(bearer(admin))
      .send({ title: ' ', body: '' });
    expect(res.status).toBe(400);
    expect((res.body as Envelope).error?.fields?.title).toBeDefined();
    expect(await RuleModel.countDocuments({})).toBe(0);
  });

  it('edits a rule', async () => {
    const { rule } = await addRule('Be on time');
    const res = await request(app)
      .patch(`/api/v1/admin/rules/${rule.id}`)
      .set(bearer(admin))
      .send({ title: 'Arrive five minutes early', body: 'So class can start on the hour.' });
    expect(res.status).toBe(200);
    expect((res.body as Envelope<RuleChange>).data?.rule).toMatchObject({
      title: 'Arrive five minutes early',
      body: 'So class can start on the hour.',
      isActive: true,
    });
    const log = await AuditLogModel.findOne({ action: 'rule.updated' }).lean();
    expect(log?.summary).toBe('Changed the rule "Arrive five minutes early".');

    const missing = await request(app)
      .patch(`/api/v1/admin/rules/${'a'.repeat(24)}`)
      .set(bearer(admin))
      .send({ title: 'Nothing here' });
    expect(missing.status).toBe(404);
    const empty = await request(app)
      .patch(`/api/v1/admin/rules/${rule.id}`)
      .set(bearer(admin))
      .send({});
    expect(empty.status).toBe(400);
  });

  it('deletes a rule and keeps the others in order', async () => {
    await addRule('One');
    const { rule: two } = await addRule('Two');
    await addRule('Three');

    const res = await request(app).delete(`/api/v1/admin/rules/${two.id}`).set(bearer(admin));
    expect(res.status).toBe(200);
    expect(titles(await adminList())).toEqual(['One', 'Three']);
    expect((await AuditLogModel.findOne({ action: 'rule.deleted' }).lean())?.summary).toBe(
      'Deleted the rule "Two".',
    );

    // A rule added after a deletion still goes last.
    await addRule('Four');
    expect(titles(await adminList())).toEqual(['One', 'Three', 'Four']);

    const again = await request(app).delete(`/api/v1/admin/rules/${two.id}`).set(bearer(admin));
    expect(again.status).toBe(404);
  });
});

describe('the order of the rules', () => {
  it('saves a new order in one request, and students see the same order', async () => {
    const one = (await addRule('One')).rule;
    const two = (await addRule('Two')).rule;
    const three = (await addRule('Three')).rule;

    const res = await request(app)
      .put('/api/v1/admin/rules/order')
      .set(bearer(admin))
      .send({ ids: [three.id, one.id, two.id] });
    expect(res.status).toBe(200);
    expect(titles((res.body as Envelope<RuleView[]>).data ?? [])).toEqual(['Three', 'One', 'Two']);
    expect(titles(await adminList())).toEqual(['Three', 'One', 'Two']);

    const mine = await studentList(await studentToken());
    expect(titles(mine.items)).toEqual(['Three', 'One', 'Two']);
    expect(await AuditLogModel.countDocuments({ action: 'rule.reordered' })).toBe(1);

    // Sending the order that is already saved changes nothing.
    await request(app)
      .put('/api/v1/admin/rules/order')
      .set(bearer(admin))
      .send({ ids: [three.id, one.id, two.id] });
    expect(await AuditLogModel.countDocuments({ action: 'rule.reordered' })).toBe(1);
  });

  it('refuses an order that leaves a rule out, adds one or repeats one', async () => {
    const one = (await addRule('One')).rule;
    const two = (await addRule('Two')).rule;
    const send = (ids: string[]) =>
      request(app).put('/api/v1/admin/rules/order').set(bearer(admin)).send({ ids });

    const short = await send([two.id]);
    expect(short.status).toBe(409);
    expect((short.body as Envelope).error?.code).toBe('RULES_CHANGED');
    expect((await send([two.id, one.id, 'b'.repeat(24)])).status).toBe(409);
    expect((await send([two.id, 'b'.repeat(24)])).status).toBe(409);
    expect((await send([two.id, two.id])).status).toBe(400);
    expect((await send([])).status).toBe(400);

    expect(titles(await adminList())).toEqual(['One', 'Two']);
  });
});

describe('what students see', () => {
  it('hides a rule that is not active', async () => {
    await addRule('Be on time');
    const { rule: hidden } = await addRule('A draft rule', { isActive: false });
    const { rule: phones } = await addRule('Phones stay in bags');
    const token = await studentToken();

    expect(titles((await studentList(token)).items)).toEqual(['Be on time', 'Phones stay in bags']);
    // The admin still sees all three.
    expect((await adminList()).map((rule) => [rule.title, rule.isActive])).toEqual([
      ['Be on time', true],
      ['A draft rule', false],
      ['Phones stay in bags', true],
    ]);

    // Turning one off hides it; turning the draft on shows it, in its place in the list.
    const off = await request(app)
      .patch(`/api/v1/admin/rules/${phones.id}`)
      .set(bearer(admin))
      .send({ isActive: false });
    expect(off.status).toBe(200);
    await request(app)
      .patch(`/api/v1/admin/rules/${hidden.id}`)
      .set(bearer(admin))
      .send({ isActive: true });
    expect(titles((await studentList(token)).items)).toEqual(['Be on time', 'A draft rule']);

    const summaries = (
      await AuditLogModel.find({ action: 'rule.updated' }).sort({ at: 1 }).lean()
    ).map((log) => log.summary);
    expect(summaries).toEqual([
      'Hid the rule "Phones stay in bags" from students.',
      'Showed the rule "A draft rule" to students.',
    ]);
  });

  it('gives only what a student needs, with the date the list last changed', async () => {
    const token = await studentToken();
    const empty = await studentList(token);
    expect(empty).toEqual({ items: [], updatedAt: null });

    const { rule } = await addRule('Be on time', { body: 'Class starts at the hour.' });
    const first = await studentList(token);
    expect(first.items).toEqual([
      { id: rule.id, title: 'Be on time', body: 'Class starts at the hour.' },
    ]);
    expect(first.updatedAt).not.toBeNull();

    // Deleting the only rule still moves the date on.
    await new Promise((resolve) => setTimeout(resolve, 5));
    await request(app).delete(`/api/v1/admin/rules/${rule.id}`).set(bearer(admin));
    const after = await studentList(token);
    expect(after.items).toEqual([]);
    expect(Date.parse(after.updatedAt ?? '')).toBeGreaterThan(Date.parse(first.updatedAt ?? ''));
  });

  it('keeps the admin pages closed to students, and the student page to the signed in', async () => {
    const { rule } = await addRule('Be on time');
    const token = await studentToken();

    expect((await request(app).get('/api/v1/admin/rules').set(bearer(token))).status).toBe(403);
    expect(
      (await request(app).post('/api/v1/admin/rules').set(bearer(token)).send({ title: 'Mine' }))
        .status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .patch(`/api/v1/admin/rules/${rule.id}`)
          .set(bearer(token))
          .send({ title: 'Changed by a student' })
      ).status,
    ).toBe(403);
    expect(
      (await request(app).delete(`/api/v1/admin/rules/${rule.id}`).set(bearer(token))).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .put('/api/v1/admin/rules/order')
          .set(bearer(token))
          .send({ ids: [rule.id] })
      ).status,
    ).toBe(403);
    expect((await request(app).get('/api/v1/me/rules')).status).toBe(401);
    expect(titles(await adminList())).toEqual(['Be on time']);
  });
});

describe('telling the students', () => {
  it('sends one notification to every active student when asked', async () => {
    const riya = await createUser({ name: 'Riya Sharma', status: 'active' });
    const kabir = await createUser({ name: 'Kabir Singh', status: 'active' });
    await createUser({ name: 'Disabled Student', status: 'disabled' });
    await createUser({ name: 'Waiting Student', status: 'pending' });

    const quiet = await addRule('Be on time');
    expect(quiet.notified).toBe(0);
    expect(await NotificationModel.countDocuments({})).toBe(0);

    const loud = await addRule('Phones stay in bags', { notify: true });
    expect(loud.notified).toBe(2);
    const notifications = await NotificationModel.find({}).lean();
    expect(notifications).toHaveLength(1);
    expect(notifications[0]).toMatchObject({
      kind: 'system',
      event: 'rules.updated',
      title: 'The rules have changed',
      link: '/student/rules',
    });
    const inbox = await InboxModel.find({}).lean();
    expect(inbox.map((item) => String(item.userId)).sort()).toEqual([riya.id, kabir.id].sort());
    // It is a notice in the portal only: no email is queued.
    expect(await JobModel.countDocuments({})).toBe(0);

    // An edit can tell them too.
    const res = await request(app)
      .patch(`/api/v1/admin/rules/${loud.rule.id}`)
      .set(bearer(admin))
      .send({ body: 'Unless the teacher asks you to use them.', notify: true });
    expect((res.body as Envelope<RuleChange>).data?.notified).toBe(2);
    expect(await NotificationModel.countDocuments({})).toBe(2);
  });
});
