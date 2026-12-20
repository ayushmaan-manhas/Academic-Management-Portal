import type { Express } from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { AuthSession, AuthUser, DeviceSession } from '@study-shack/shared';
import { createApp } from '../../app.js';
import { JobModel } from '../../jobs/job.model.js';
import {
  bearer,
  createUser,
  refreshCookieOf,
  signIn,
  TEST_PASSWORD,
  type Envelope,
} from '../../test/factories.js';
import { startTestDatabase, stopTestDatabase } from '../../test/mongo.js';
import { AuditLogModel } from '../audit/audit-log.model.js';
import { UserModel } from '../users/user.model.js';
import { PasswordResetModel } from './password-reset.model.js';
import { SessionModel } from './session.model.js';

let app: Express;

beforeAll(async () => {
  await startTestDatabase();
  app = createApp();
});

afterAll(async () => {
  await stopTestDatabase();
});

beforeEach(async () => {
  await Promise.all([
    UserModel.deleteMany({}),
    SessionModel.deleteMany({}),
    PasswordResetModel.deleteMany({}),
    JobModel.deleteMany({}),
    AuditLogModel.deleteMany({}),
  ]);
});

const login = (username: string, password: string) =>
  request(app).post('/api/v1/auth/login').send({ username, password });

const refreshWith = (cookie: string) =>
  request(app).post('/api/v1/auth/refresh').set('Cookie', cookie);

const errorCode = (res: request.Response): string | undefined => (res.body as Envelope).error?.code;

describe('signing in', () => {
  it('returns an access token and the user, and puts the refresh token in a locked-down cookie', async () => {
    const user = await createUser({ username: 'riya', name: 'Riya Sharma' });

    const res = await login('riya', TEST_PASSWORD);
    const body = res.body as Envelope<AuthSession>;

    expect(res.status).toBe(200);
    expect(body.data?.accessToken).toEqual(expect.any(String));
    expect(body.data?.expiresIn).toBe(900);
    expect(body.data?.user).toMatchObject({
      id: user.id,
      role: 'student',
      username: 'riya',
      name: 'Riya Sharma',
      mustChangePassword: false,
    });
    // The body never holds the refresh token, and never the password hash.
    expect(JSON.stringify(res.body)).not.toContain('refreshToken');
    expect(JSON.stringify(res.body)).not.toContain('passwordHash');

    const setCookie = (res.headers['set-cookie'] as unknown as string[]).join('\n');
    expect(setCookie).toMatch(/ss_refresh=/);
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Strict/);
    expect(setCookie).toMatch(/Path=\/api\/v1\/auth/);
  });

  it('accepts the username in any letter case, with spaces around it', async () => {
    await createUser({ username: 'riya' });
    const res = await login('  RIYA ', TEST_PASSWORD);
    expect(res.status).toBe(200);
  });

  it('stores only a hash of the refresh token', async () => {
    await createUser({ username: 'riya' });
    const signedIn = await signIn(app, 'riya');

    const sessions = await SessionModel.find().lean();
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.tokenHash).not.toBe(signedIn.refreshToken);
    expect(JSON.stringify(sessions)).not.toContain(signedIn.refreshToken);
  });

  it('never puts the refresh token in a response body, and takes it only from the cookie', async () => {
    await createUser({ username: 'riya' });

    // The header the dropped native app would have sent changes nothing.
    const res = await login('riya', TEST_PASSWORD).set('X-Client', 'mobile');
    const cookie = refreshCookieOf(res);

    expect(res.status).toBe(200);
    expect(JSON.stringify(res.body)).not.toContain('refreshToken');
    expect(cookie).toBeDefined();

    // A refresh token sent in the body is ignored: without the cookie nobody is signed in.
    const refreshed = await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Client', 'mobile')
      .send({ refreshToken: cookie?.slice('ss_refresh='.length) });
    expect(refreshed.status).toBe(401);
  });

  it('gives the same answer for a wrong password and an unknown username', async () => {
    await createUser({ username: 'riya' });

    const wrongPassword = await login('riya', 'not-the-password');
    const unknownUser = await login('nobody', 'not-the-password');

    expect(wrongPassword.status).toBe(401);
    expect(unknownUser.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownUser.body);
    expect(errorCode(wrongPassword)).toBe('INVALID_CREDENTIALS');
    expect(refreshCookieOf(wrongPassword)).toBeUndefined();
  });

  it('rejects a request with missing fields, naming them', async () => {
    const res = await request(app).post('/api/v1/auth/login').send({ username: 'riya' });
    const body = res.body as Envelope;

    expect(res.status).toBe(400);
    expect(body.error?.code).toBe('VALIDATION_ERROR');
    expect(body.error?.fields).toHaveProperty('password');
  });

  it.each([
    ['pending', 'ACCOUNT_PENDING'],
    ['rejected', 'ACCOUNT_REJECTED'],
    ['disabled', 'ACCOUNT_DISABLED'],
  ] as const)('explains why a %s account cannot sign in', async (status, code) => {
    await createUser({ username: 'riya', status });

    const res = await login('riya', TEST_PASSWORD);
    expect(res.status).toBe(403);
    expect(errorCode(res)).toBe(code);

    // The reason is only given to someone who knows the password.
    const guess = await login('riya', 'not-the-password');
    expect(errorCode(guess)).toBe('INVALID_CREDENTIALS');
  });
});

describe('lockout', () => {
  it('locks the account after 5 wrong passwords, even for the right one', async () => {
    await createUser({ username: 'riya' });

    for (let attempt = 1; attempt <= 4; attempt += 1) {
      expect(errorCode(await login('riya', 'wrong'))).toBe('INVALID_CREDENTIALS');
    }
    const fifth = await login('riya', 'wrong');
    expect(fifth.status).toBe(423);
    expect(errorCode(fifth)).toBe('ACCOUNT_LOCKED');
    expect((fifth.body as Envelope).error?.message).toMatch(/15 minutes/);

    const rightPassword = await login('riya', TEST_PASSWORD);
    expect(rightPassword.status).toBe(423);
    expect(errorCode(rightPassword)).toBe('ACCOUNT_LOCKED');
  });

  it('unlocks by itself once the 15 minutes have passed', async () => {
    const user = await createUser({ username: 'riya' });
    for (let attempt = 1; attempt <= 5; attempt += 1) await login('riya', 'wrong');

    // Move the lock into the past instead of waiting.
    await UserModel.updateOne({ _id: user._id }, { lockedUntil: new Date(Date.now() - 1_000) });

    expect((await login('riya', TEST_PASSWORD)).status).toBe(200);
    const after = await UserModel.findById(user._id).lean();
    expect(after?.failedLogins).toBe(0);
    expect(after?.lockedUntil).toBeNull();
  });

  it('forgets earlier misses after a successful sign-in', async () => {
    const user = await createUser({ username: 'riya' });
    for (let attempt = 1; attempt <= 4; attempt += 1) await login('riya', 'wrong');

    expect((await login('riya', TEST_PASSWORD)).status).toBe(200);
    expect((await UserModel.findById(user._id).lean())?.failedLogins).toBe(0);

    // So one more miss does not lock the account.
    expect(errorCode(await login('riya', 'wrong'))).toBe('INVALID_CREDENTIALS');
  });
});

describe('refresh tokens', () => {
  it('swaps the refresh token for a new one each time (rotation)', async () => {
    await createUser({ username: 'riya' });
    const first = await signIn(app, 'riya');

    const res = await refreshWith(first.cookie);
    const body = res.body as Envelope<AuthSession>;
    const secondCookie = refreshCookieOf(res);

    expect(res.status).toBe(200);
    expect(body.data?.accessToken).toEqual(expect.any(String));
    expect(body.data?.user.username).toBe('riya');
    expect(secondCookie).toBeDefined();
    expect(secondCookie).not.toBe(first.cookie);

    // The new token works too, and the chain stays in one family.
    expect((await refreshWith(secondCookie ?? '')).status).toBe(200);
    expect(await SessionModel.distinct('familyId')).toHaveLength(1);
  });

  it('ends the whole login when an old refresh token is used again (reuse detection)', async () => {
    await createUser({ username: 'riya' });
    const first = await signIn(app, 'riya');
    const rotated = refreshCookieOf(await refreshWith(first.cookie)) ?? '';

    // Someone replays the token that was already swapped.
    const replay = await refreshWith(first.cookie);
    expect(replay.status).toBe(401);
    expect(errorCode(replay)).toBe('UNAUTHENTICATED');

    // The newest token is dead as well: the family was revoked.
    expect((await refreshWith(rotated)).status).toBe(401);
    expect(await SessionModel.countDocuments({ revokedAt: null })).toBe(0);
  });

  it('leaves the account’s other devices signed in when one login is revoked for reuse', async () => {
    await createUser({ username: 'riya' });
    const phone = await signIn(app, 'riya');
    const laptop = await signIn(app, 'riya');

    await refreshWith(phone.cookie);
    await refreshWith(phone.cookie);

    expect((await refreshWith(laptop.cookie)).status).toBe(200);
  });

  it('rejects a missing, made-up or expired refresh token', async () => {
    await createUser({ username: 'riya' });
    const signedIn = await signIn(app, 'riya');

    expect((await request(app).post('/api/v1/auth/refresh')).status).toBe(401);
    expect((await refreshWith(`ss_refresh=${'x'.repeat(43)}`)).status).toBe(401);

    await SessionModel.updateMany({}, { expiresAt: new Date(Date.now() - 1_000) });
    expect((await refreshWith(signedIn.cookie)).status).toBe(401);
  });

  it('stops working when the account is disabled', async () => {
    const user = await createUser({ username: 'riya' });
    const signedIn = await signIn(app, 'riya');

    await UserModel.updateOne({ _id: user._id }, { status: 'disabled' });
    expect((await refreshWith(signedIn.cookie)).status).toBe(401);
  });

  it('is ended by signing out', async () => {
    await createUser({ username: 'riya' });
    const signedIn = await signIn(app, 'riya');

    const out = await request(app).post('/api/v1/auth/logout').set('Cookie', signedIn.cookie);
    expect(out.status).toBe(200);
    // The browser is told to drop the cookie.
    expect((out.headers['set-cookie'] as unknown as string[]).join('\n')).toMatch(
      /ss_refresh=;.*Expires=Thu, 01 Jan 1970/,
    );

    expect((await refreshWith(signedIn.cookie)).status).toBe(401);
    // Signing out twice, or with no cookie at all, is not an error.
    expect((await request(app).post('/api/v1/auth/logout')).status).toBe(200);
  });
});

describe('access tokens and role guards', () => {
  it('returns the signed-in user from /auth/me', async () => {
    await createUser({ username: 'riya', name: 'Riya Sharma' });
    const { accessToken } = await signIn(app, 'riya');

    const res = await request(app).get('/api/v1/auth/me').set(bearer(accessToken));
    expect(res.status).toBe(200);
    expect((res.body as Envelope<AuthUser>).data).toMatchObject({
      username: 'riya',
      name: 'Riya Sharma',
      preferences: { theme: 'system', reduceMotion: false },
    });
  });

  it('turns away requests with no token, a made-up token or a tampered token', async () => {
    await createUser({ username: 'riya' });
    const { accessToken } = await signIn(app, 'riya');
    const tampered = `${accessToken.slice(0, -4)}AAAA`;

    for (const headers of [{}, bearer('not-a-token'), bearer(tampered), { Authorization: 'x' }]) {
      const res = await request(app).get('/api/v1/auth/me').set(headers);
      expect(res.status).toBe(401);
      expect(errorCode(res)).toBe('UNAUTHENTICATED');
    }
  });

  it('lets the admin into admin routes and keeps students out', async () => {
    await createUser({ username: 'teacher', role: 'admin' });
    await createUser({ username: 'riya', role: 'student' });
    const admin = await signIn(app, 'teacher');
    const student = await signIn(app, 'riya');

    const asAdmin = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set(bearer(admin.accessToken));
    expect(asAdmin.status).toBe(200);
    expect((asAdmin.body as Envelope).meta).toEqual({ page: 1, limit: 20, total: 0 });

    const asStudent = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set(bearer(student.accessToken));
    expect(asStudent.status).toBe(403);
    expect(errorCode(asStudent)).toBe('FORBIDDEN');

    const asNobody = await request(app).get('/api/v1/admin/audit-logs');
    expect(asNobody.status).toBe(401);
  });

  it('takes the role from the database, so a demoted admin loses access at once', async () => {
    const user = await createUser({ username: 'teacher', role: 'admin' });
    const { accessToken } = await signIn(app, 'teacher');

    await UserModel.updateOne({ _id: user._id }, { role: 'student' });
    const res = await request(app).get('/api/v1/admin/audit-logs').set(bearer(accessToken));
    expect(res.status).toBe(403);
  });

  it('stops accepting the token as soon as the account is disabled', async () => {
    const user = await createUser({ username: 'riya' });
    const { accessToken } = await signIn(app, 'riya');

    await UserModel.updateOne({ _id: user._id }, { status: 'disabled' });
    expect((await request(app).get('/api/v1/auth/me').set(bearer(accessToken))).status).toBe(401);
  });

  it('stops accepting tokens issued before the password changed', async () => {
    const user = await createUser({ username: 'riya' });
    const { accessToken } = await signIn(app, 'riya');

    await UserModel.updateOne(
      { _id: user._id },
      { passwordChangedAt: new Date(Date.now() + 5_000) },
    );
    expect((await request(app).get('/api/v1/auth/me').set(bearer(accessToken))).status).toBe(401);
  });

  it('holds someone who must change their password to the pages that let them do it', async () => {
    await createUser({ username: 'teacher', role: 'admin', mustChangePassword: true });
    const { accessToken } = await signIn(app, 'teacher');

    const blocked = await request(app).get('/api/v1/admin/audit-logs').set(bearer(accessToken));
    expect(blocked.status).toBe(403);
    expect(errorCode(blocked)).toBe('PASSWORD_CHANGE_REQUIRED');

    const me = await request(app).get('/api/v1/auth/me').set(bearer(accessToken));
    expect((me.body as Envelope<AuthUser>).data?.mustChangePassword).toBe(true);

    const changed = await request(app)
      .post('/api/v1/auth/change-password')
      .set(bearer(accessToken))
      .send({ currentPassword: TEST_PASSWORD, newPassword: 'a-brand-new-password' });
    const fresh = (changed.body as Envelope<AuthSession>).data;
    expect(changed.status).toBe(200);
    expect(fresh?.user.mustChangePassword).toBe(false);

    const allowed = await request(app)
      .get('/api/v1/admin/audit-logs')
      .set(bearer(fresh?.accessToken ?? ''));
    expect(allowed.status).toBe(200);
  });
});

describe('changing the password', () => {
  const change = (token: string, body: Record<string, string>) =>
    request(app).post('/api/v1/auth/change-password').set(bearer(token)).send(body);

  it('needs the current password', async () => {
    await createUser({ username: 'riya' });
    const { accessToken } = await signIn(app, 'riya');

    const res = await change(accessToken, {
      currentPassword: 'not-it',
      newPassword: 'a-brand-new-password',
    });
    expect(res.status).toBe(400);
    expect((res.body as Envelope).error?.fields).toEqual({
      currentPassword: ['That is not your current password.'],
    });
    expect((await login('riya', TEST_PASSWORD)).status).toBe(200);
  });

  it('refuses a short password, or the same password again', async () => {
    await createUser({ username: 'riya' });
    const { accessToken } = await signIn(app, 'riya');

    const short = await change(accessToken, { currentPassword: TEST_PASSWORD, newPassword: 'abc' });
    expect(short.status).toBe(400);
    expect((short.body as Envelope).error?.fields).toHaveProperty('newPassword');

    const same = await change(accessToken, {
      currentPassword: TEST_PASSWORD,
      newPassword: TEST_PASSWORD,
    });
    expect(same.status).toBe(400);
  });

  it('signs out every other device and keeps this one', async () => {
    await createUser({ username: 'riya' });
    const laptop = await signIn(app, 'riya');
    const phone = await signIn(app, 'riya');

    const res = await change(laptop.accessToken, {
      currentPassword: TEST_PASSWORD,
      newPassword: 'a-brand-new-password',
    });
    expect(res.status).toBe(200);

    expect((await refreshWith(phone.cookie)).status).toBe(401);
    expect((await refreshWith(laptop.cookie)).status).toBe(200);

    expect((await login('riya', TEST_PASSWORD)).status).toBe(401);
    expect((await login('riya', 'a-brand-new-password')).status).toBe(200);
  });

  it('queues a "your password was changed" email', async () => {
    await createUser({ username: 'riya', email: 'riya@example.com' });
    const { accessToken } = await signIn(app, 'riya');
    await change(accessToken, {
      currentPassword: TEST_PASSWORD,
      newPassword: 'a-brand-new-password',
    });

    const jobs = await JobModel.find().lean();
    expect(jobs).toHaveLength(1);
    expect(jobs[0]).toMatchObject({ type: 'email.send', status: 'queued' });
    expect(jobs[0]?.payload).toMatchObject({
      to: ['riya@example.com'],
      subject: 'Your Study Shack password was changed',
    });
  });

  it('writes an audit entry when the admin does it, which the admin can then read', async () => {
    await createUser({ username: 'teacher', role: 'admin', name: 'Asha Rao' });
    const { accessToken } = await signIn(app, 'teacher');
    const changed = await change(accessToken, {
      currentPassword: TEST_PASSWORD,
      newPassword: 'a-brand-new-password',
    });
    const fresh = (changed.body as Envelope<AuthSession>).data?.accessToken ?? '';

    const res = await request(app).get('/api/v1/admin/audit-logs').set(bearer(fresh));
    const body = res.body as Envelope<
      Array<{ action: string; summary: string; actorName: string }>
    >;
    expect(body.meta?.total).toBe(1);
    expect(body.data?.[0]).toMatchObject({
      action: 'auth.password_changed',
      actorName: 'Asha Rao',
      summary: 'Asha Rao changed their password.',
    });
  });
});

describe('forgot and reset password', () => {
  const forgot = (username: string) =>
    request(app).post('/api/v1/auth/forgot-password').send({ username });

  // Pulls the reset token out of the queued email, the way a person would click the link.
  async function tokenFromQueuedEmail(): Promise<string> {
    const job = await JobModel.findOne({ 'payload.subject': 'Reset your Study Shack password' });
    const text = typeof job?.payload.text === 'string' ? job.payload.text : '';
    const match = /http:\/\/localhost:5173\/reset-password\/([\w-]+)/.exec(text);
    if (!match?.[1]) throw new Error('No reset link in the queued email.');
    return match[1];
  }

  it('answers the same way whether or not the username exists', async () => {
    await createUser({ username: 'riya' });

    const known = await forgot('riya');
    const unknown = await forgot('nobody');

    expect(known.status).toBe(200);
    expect(unknown.status).toBe(200);
    expect(known.body).toEqual(unknown.body);
    // Only the real account got an email.
    expect(await JobModel.countDocuments()).toBe(1);
  });

  it('queues an email with a link, and stores only a hash of the token', async () => {
    await createUser({ username: 'riya', name: 'Riya Sharma', email: 'riya@example.com' });
    await forgot('riya');

    const job = await JobModel.findOne().lean();
    expect(job?.payload).toMatchObject({ to: ['riya@example.com'] });
    expect(String(job?.payload.html)).toContain('Riya Sharma');

    const token = await tokenFromQueuedEmail();
    const resets = await PasswordResetModel.find().lean();
    expect(resets).toHaveLength(1);
    expect(resets[0]?.tokenHash).not.toBe(token);
    const minutesLeft = ((resets[0]?.expiresAt.getTime() ?? 0) - Date.now()) / 60_000;
    expect(minutesLeft).toBeGreaterThan(29);
    expect(minutesLeft).toBeLessThanOrEqual(30);
  });

  it('sends nothing for an account with no email, or one that is not active', async () => {
    await createUser({ username: 'noemail', email: null });
    await createUser({ username: 'waiting', status: 'pending' });

    expect((await forgot('noemail')).status).toBe(200);
    expect((await forgot('waiting')).status).toBe(200);
    expect(await JobModel.countDocuments()).toBe(0);
  });

  it('resets the password end to end, once', async () => {
    const user = await createUser({ username: 'riya' });
    const oldDevice = await signIn(app, 'riya');
    // The account is locked out too, which a reset should clear.
    await UserModel.updateOne(
      { _id: user._id },
      { lockedUntil: new Date(Date.now() + 600_000), failedLogins: 3 },
    );

    await forgot('riya');
    const token = await tokenFromQueuedEmail();

    const check = await request(app).get(`/api/v1/auth/reset-password/${token}`);
    expect(check.status).toBe(200);
    expect((check.body as Envelope).data).toEqual({ valid: true });

    const reset = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'a-brand-new-password' });
    expect(reset.status).toBe(200);

    // The new password works, the old one does not, and old devices are signed out.
    expect((await login('riya', 'a-brand-new-password')).status).toBe(200);
    expect((await login('riya', TEST_PASSWORD)).status).toBe(401);
    expect((await refreshWith(oldDevice.cookie)).status).toBe(401);

    // The link is used up.
    const again = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'another-password-1' });
    expect(again.status).toBe(410);
    expect(errorCode(again)).toBe('RESET_LINK_INVALID');
    expect((await request(app).get(`/api/v1/auth/reset-password/${token}`)).status).toBe(410);
  });

  it('refuses an expired or made-up link', async () => {
    await createUser({ username: 'riya' });
    await forgot('riya');
    const token = await tokenFromQueuedEmail();
    await PasswordResetModel.updateMany({}, { expiresAt: new Date(Date.now() - 1_000) });

    const expired = await request(app)
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'a-brand-new-password' });
    expect(expired.status).toBe(410);

    const madeUp = await request(app).get(`/api/v1/auth/reset-password/${'z'.repeat(43)}`);
    expect(madeUp.status).toBe(410);
    expect((await login('riya', TEST_PASSWORD)).status).toBe(200);
  });

  it('keeps only the newest link working', async () => {
    await createUser({ username: 'riya' });
    await forgot('riya');
    const first = await tokenFromQueuedEmail();
    await JobModel.deleteMany({});
    await forgot('riya');
    const second = await tokenFromQueuedEmail();

    expect((await request(app).get(`/api/v1/auth/reset-password/${first}`)).status).toBe(410);
    expect((await request(app).get(`/api/v1/auth/reset-password/${second}`)).status).toBe(200);
  });
});

describe('devices', () => {
  const list = (token: string) => request(app).get('/api/v1/auth/sessions').set(bearer(token));

  it('lists each signed-in device once, with this one first', async () => {
    await createUser({ username: 'riya' });
    const phoneBrowser =
      'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36';
    const phone = await request(app)
      .post('/api/v1/auth/login')
      .set('User-Agent', phoneBrowser)
      .send({ username: 'riya', password: TEST_PASSWORD });
    const phoneCookie = refreshCookieOf(phone) ?? '';
    // Rotating the phone's token must not make it show up twice.
    await refreshWith(phoneCookie).set('User-Agent', phoneBrowser);

    const laptopRes = await request(app)
      .post('/api/v1/auth/login')
      .set(
        'User-Agent',
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36 Edg/140.0',
      )
      .send({ username: 'riya', password: TEST_PASSWORD });
    const laptopToken = (laptopRes.body as Envelope<AuthSession>).data?.accessToken ?? '';

    const res = await list(laptopToken);
    const devices = (res.body as Envelope<DeviceSession[]>).data ?? [];

    expect(res.status).toBe(200);
    expect(devices.map((device) => [device.device, device.current])).toEqual([
      ['Edge on Windows', true],
      ['Chrome on Android', false],
    ]);
  });

  it('signs out one device and leaves the others', async () => {
    await createUser({ username: 'riya' });
    const laptop = await signIn(app, 'riya');
    const phone = await signIn(app, 'riya');

    const devices = ((await list(laptop.accessToken)).body as Envelope<DeviceSession[]>).data ?? [];
    const other = devices.find((device) => !device.current);

    const res = await request(app)
      .delete(`/api/v1/auth/sessions/${other?.id ?? ''}`)
      .set(bearer(laptop.accessToken));
    expect(res.status).toBe(200);

    expect((await refreshWith(phone.cookie)).status).toBe(401);
    expect((await refreshWith(laptop.cookie)).status).toBe(200);
  });

  it('cannot see or sign out someone else’s device', async () => {
    await createUser({ username: 'riya' });
    await createUser({ username: 'arjun' });
    const riya = await signIn(app, 'riya');
    const arjun = await signIn(app, 'arjun');
    const riyaDevice = (((await list(riya.accessToken)).body as Envelope<DeviceSession[]>).data ??
      [])[0];

    const arjunList = ((await list(arjun.accessToken)).body as Envelope<DeviceSession[]>).data;
    expect(arjunList).toHaveLength(1);

    const res = await request(app)
      .delete(`/api/v1/auth/sessions/${riyaDevice?.id ?? ''}`)
      .set(bearer(arjun.accessToken));
    expect(res.status).toBe(404);
    expect((await refreshWith(riya.cookie)).status).toBe(200);
  });
});

describe('preferences', () => {
  it('saves the theme and reduce-motion choices, one at a time', async () => {
    await createUser({ username: 'riya' });
    const { accessToken } = await signIn(app, 'riya');
    const patch = (body: Record<string, unknown>) =>
      request(app).patch('/api/v1/me/preferences').set(bearer(accessToken)).send(body);

    const themed = await patch({ theme: 'light' });
    expect((themed.body as Envelope<AuthUser>).data?.preferences).toEqual({
      theme: 'light',
      reduceMotion: false,
    });

    const calmer = await patch({ reduceMotion: true });
    expect((calmer.body as Envelope<AuthUser>).data?.preferences).toEqual({
      theme: 'light',
      reduceMotion: true,
    });

    expect((await patch({ theme: 'neon' })).status).toBe(400);
    expect((await patch({})).status).toBe(400);
    expect(
      (await request(app).patch('/api/v1/me/preferences').send({ theme: 'dark' })).status,
    ).toBe(401);
  });
});
