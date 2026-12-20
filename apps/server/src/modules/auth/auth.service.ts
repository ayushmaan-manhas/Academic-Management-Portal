import type { ClientSession } from 'mongoose';
import {
  AUTH_ERROR_CODES,
  LOCKOUT_MINUTES,
  MAX_FAILED_LOGINS,
  RESET_LINK_MINUTES,
  type AuthSession,
  type AuthUser,
  type ChangePasswordInput,
  type DeviceSession,
  type LoginInput,
  type ResetPasswordInput,
} from '@study-shack/shared';
import { getEnv } from '../../config/env.js';
import { enqueueEmail } from '../../jobs/queue.js';
import { ACCESS_TOKEN_SECONDS, signAccessToken } from '../../lib/access-token.js';
import { AppError } from '../../lib/app-error.js';
import { passwordChangedEmail, passwordResetEmail } from '../../lib/mail/templates.js';
import { hashPassword, verifyAgainstDummy, verifyPassword } from '../../lib/password.js';
import { describeDevice, type RequestInfo } from '../../lib/request-info.js';
import { hashToken, randomId, randomToken } from '../../lib/secure-tokens.js';
import { afterCommit, withTransaction } from '../../lib/with-transaction.js';
import { realtime } from '../../realtime/hub.js';
import { recordAudit } from '../audit/audit.service.js';
import { removeDevicesOfLogin } from '../push/push.service.js';
import { UserModel, type UserDocument } from '../users/user.model.js';
import { accountEmails, resetLinkEmails, toAuthUser } from '../users/user.service.js';
import { PasswordResetModel } from './password-reset.model.js';
import { SessionModel } from './session.model.js';

export const REFRESH_TOKEN_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;

// What a sign-in or refresh hands back to the controller. The refresh token is kept
// apart from `session` because on the web it goes into a cookie, not the response body.
export interface IssuedLogin {
  session: AuthSession;
  refreshToken: string;
}

const invalidCredentials = (): AppError =>
  new AppError(401, AUTH_ERROR_CODES.invalidCredentials, 'Wrong username or password.');

const signedOut = (): AppError =>
  new AppError(401, AUTH_ERROR_CODES.unauthenticated, 'Your session has ended. Sign in again.');

function lockedError(until: Date, now: Date): AppError {
  const minutes = Math.max(1, Math.ceil((until.getTime() - now.getTime()) / MINUTE_MS));
  return new AppError(
    423,
    AUTH_ERROR_CODES.locked,
    `Too many wrong passwords. Try again in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}, or reset your password.`,
  );
}

// Only an active account may sign in. Each other status gets its own explanation.
function assertMaySignIn(user: UserDocument): void {
  if (user.status === 'pending') {
    throw new AppError(
      403,
      AUTH_ERROR_CODES.pending,
      'Your registration is waiting for the academy to approve it. We will email you when it is.',
    );
  }
  if (user.status === 'rejected') {
    throw new AppError(
      403,
      AUTH_ERROR_CODES.rejected,
      'Your registration was not approved. Please contact the academy.',
    );
  }
  if (user.status === 'disabled') {
    throw new AppError(
      403,
      AUTH_ERROR_CODES.disabled,
      'This account has been turned off. Please contact the academy.',
    );
  }
}

// Creates a refresh token for a login. `familyId` ties together every token that
// one sign-in on one device produces as it is rotated.
async function createSession(
  user: UserDocument,
  info: RequestInfo,
  family: { id: string; signedInAt: Date },
  dbSession?: ClientSession,
): Promise<{ refreshToken: string; sessionId: UserDocument['_id'] }> {
  const refreshToken = randomToken();
  const [created] = await SessionModel.create(
    [
      {
        userId: user._id,
        familyId: family.id,
        tokenHash: hashToken(refreshToken),
        client: info.client,
        userAgent: info.userAgent,
        ip: info.ip,
        signedInAt: family.signedInAt,
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_DAYS * DAY_MS),
      },
    ],
    dbSession ? { session: dbSession } : {},
  );
  if (!created) throw new Error('The session was not created.');
  return { refreshToken, sessionId: created._id };
}

async function buildLogin(
  user: UserDocument,
  familyId: string,
  refreshToken: string,
): Promise<IssuedLogin> {
  const accessToken = await signAccessToken({ userId: user.id, role: user.role, familyId });
  return {
    session: { accessToken, expiresIn: ACCESS_TOKEN_SECONDS, user: toAuthUser(user) },
    refreshToken,
  };
}

export async function login(input: LoginInput, info: RequestInfo): Promise<IssuedLogin> {
  const now = new Date();
  const user = await UserModel.findOne({ username: input.username });
  if (!user) {
    await verifyAgainstDummy(input.password);
    throw invalidCredentials();
  }

  if (user.lockedUntil && user.lockedUntil > now) throw lockedError(user.lockedUntil, now);

  if (!(await verifyPassword(input.password, user.passwordHash))) {
    // Count the miss in the database itself ($inc), so two wrong guesses sent at the
    // same moment are both counted.
    const updated = await UserModel.findByIdAndUpdate(
      user._id,
      { $inc: { failedLogins: 1 } },
      { returnDocument: 'after' },
    );
    if (updated && updated.failedLogins >= MAX_FAILED_LOGINS) {
      const until = new Date(now.getTime() + LOCKOUT_MINUTES * MINUTE_MS);
      await UserModel.updateOne({ _id: user._id }, { lockedUntil: until, failedLogins: 0 });
      throw lockedError(until, now);
    }
    throw invalidCredentials();
  }

  // The password is right, so it is now safe to say why the account cannot be used.
  assertMaySignIn(user);

  user.failedLogins = 0;
  user.lockedUntil = null;
  user.lastLoginAt = now;
  await user.save();

  const familyId = randomId();
  const { refreshToken } = await createSession(user, info, { id: familyId, signedInAt: now });
  return buildLogin(user, familyId, refreshToken);
}

// Swaps a refresh token for a new access token and a new refresh token ("rotation").
// The old refresh token stops working at once. If an old one ever shows up again,
// someone has a copy they should not have, so the whole login is ended ("reuse detection").
export async function refresh(refreshToken: string, info: RequestInfo): Promise<IssuedLogin> {
  const tokenHash = hashToken(refreshToken);
  const now = new Date();

  const outcome = await withTransaction(async (dbSession) => {
    const current = await SessionModel.findOne({ tokenHash }).session(dbSession);
    if (!current || current.expiresAt <= now) return { kind: 'invalid' as const };

    if (current.revokedAt) {
      // A token that was already replaced or signed out. End every token in its family.
      if (current.replacedBy) {
        await SessionModel.updateMany(
          { familyId: current.familyId, revokedAt: null },
          { revokedAt: now },
          { session: dbSession },
        );
        return { kind: 'reused' as const, userId: String(current.userId) };
      }
      return { kind: 'invalid' as const };
    }

    const user = await UserModel.findById(current.userId).session(dbSession);
    if (!user || user.status !== 'active') {
      current.revokedAt = now;
      await current.save({ session: dbSession });
      return { kind: 'invalid' as const };
    }

    const next = await createSession(
      user,
      info,
      { id: current.familyId, signedInAt: current.signedInAt },
      dbSession,
    );
    current.revokedAt = now;
    current.replacedBy = next.sessionId;
    await current.save({ session: dbSession });
    return { kind: 'rotated' as const, user, familyId: current.familyId, token: next.refreshToken };
  });

  if (outcome.kind !== 'rotated') throw signedOut();
  return buildLogin(outcome.user, outcome.familyId, outcome.token);
}

// Signing out ends the whole login on this device. It never fails: a token that
// is already gone is as signed out as it can be.
export async function logout(refreshToken: string | undefined): Promise<void> {
  if (!refreshToken) return;
  const current = await SessionModel.findOne({ tokenHash: hashToken(refreshToken) });
  if (!current) return;
  await SessionModel.updateMany(
    { familyId: current.familyId, revokedAt: null },
    { revokedAt: new Date() },
  );
  // This device's push notifications end with its login.
  await removeDevicesOfLogin(current.familyId);
}

export async function getMe(userId: string): Promise<AuthUser> {
  const user = await UserModel.findById(userId).lean();
  if (!user) throw signedOut();
  return toAuthUser(user);
}

function formatIst(date: Date): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).format(date);
}

async function queuePasswordChangedEmail(
  user: UserDocument,
  when: Date,
  dbSession: ClientSession,
): Promise<void> {
  const to = await accountEmails(user);
  if (to.length === 0) return;
  await enqueueEmail(
    passwordChangedEmail({
      to,
      name: user.name,
      username: user.username,
      when: `${formatIst(when)} (India time)`,
    }),
    dbSession,
  );
}

// Changes the password of the signed-in user and signs out every other device.
// The caller gets a fresh access token, because tokens issued before a password
// change stop being accepted (see requireAuth).
export async function changePassword(
  actor: { id: string; familyId: string },
  input: ChangePasswordInput,
  info: RequestInfo,
): Promise<AuthSession> {
  const user = await UserModel.findById(actor.id);
  if (!user) throw signedOut();

  if (!(await verifyPassword(input.currentPassword, user.passwordHash))) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', {
      currentPassword: ['That is not your current password.'],
    });
  }

  const passwordHash = await hashPassword(input.newPassword);
  const now = new Date();

  await withTransaction(async (dbSession) => {
    await UserModel.updateOne(
      { _id: user._id },
      { passwordHash, passwordChangedAt: now, mustChangePassword: false },
      { session: dbSession },
    );
    await SessionModel.updateMany(
      { userId: user._id, familyId: { $ne: actor.familyId }, revokedAt: null },
      { revokedAt: now },
      { session: dbSession },
    );
    if (user.role === 'admin') {
      await recordAudit(
        {
          actorId: actor.id,
          action: 'auth.password_changed',
          entity: 'user',
          entityId: actor.id,
          summary: `${user.name} changed their password.`,
          ip: info.ip,
        },
        dbSession,
      );
    }
    await queuePasswordChangedEmail(user, now, dbSession);
    // Every live connection was opened with an old token. This tab connects again
    // with its new one; the others cannot.
    afterCommit(dbSession, () => realtime.disconnectUser(user.id));
  });

  user.mustChangePassword = false;
  const accessToken = await signAccessToken({
    userId: actor.id,
    role: user.role,
    familyId: actor.familyId,
  });
  return { accessToken, expiresIn: ACCESS_TOKEN_SECONDS, user: toAuthUser(user) };
}

// Starts a password reset. It gives the caller nothing back, so the response is the
// same whether or not the username exists and nobody can use it to find usernames.
export async function forgotPassword(username: string): Promise<void> {
  const user = await UserModel.findOne({ username });
  if (!user || user.status !== 'active') return;
  const to = await resetLinkEmails(user);
  if (to.length === 0) return;

  const token = randomToken();
  const link = `${getEnv().WEB_ORIGIN}/reset-password/${token}`;

  await withTransaction(async (dbSession) => {
    // Only the newest link works, so asking again cancels the earlier ones.
    await PasswordResetModel.deleteMany({ userId: user._id, usedAt: null }, { session: dbSession });
    await PasswordResetModel.create(
      [
        {
          userId: user._id,
          tokenHash: hashToken(token),
          expiresAt: new Date(Date.now() + RESET_LINK_MINUTES * MINUTE_MS),
        },
      ],
      { session: dbSession },
    );
    await enqueueEmail(
      passwordResetEmail({
        to,
        name: user.name,
        username: user.username,
        link,
        minutes: RESET_LINK_MINUTES,
      }),
      dbSession,
    );
  });
}

const resetLinkInvalid = (): AppError =>
  new AppError(
    410,
    AUTH_ERROR_CODES.resetLinkInvalid,
    'This reset link has expired or was already used. Ask for a new one.',
  );

// Lets the reset page check its link before showing the form.
export async function checkResetToken(token: string): Promise<void> {
  const reset = await PasswordResetModel.findOne({
    tokenHash: hashToken(token),
    usedAt: null,
    expiresAt: { $gt: new Date() },
  }).lean();
  if (!reset) throw resetLinkInvalid();
}

export async function resetPassword(input: ResetPasswordInput, info: RequestInfo): Promise<void> {
  const passwordHash = await hashPassword(input.password);
  const now = new Date();

  await withTransaction(async (dbSession) => {
    // Marking the link used and finding it are one step, so it can never be used twice.
    const reset = await PasswordResetModel.findOneAndUpdate(
      { tokenHash: hashToken(input.token), usedAt: null, expiresAt: { $gt: now } },
      { usedAt: now },
      { session: dbSession },
    );
    if (!reset) throw resetLinkInvalid();

    const user = await UserModel.findById(reset.userId).session(dbSession);
    if (!user || user.status !== 'active') throw resetLinkInvalid();

    user.passwordHash = passwordHash;
    user.passwordChangedAt = now;
    user.mustChangePassword = false;
    user.failedLogins = 0;
    user.lockedUntil = null;
    await user.save({ session: dbSession });

    // Whoever knew the old password is signed out everywhere.
    await SessionModel.updateMany(
      { userId: user._id, revokedAt: null },
      { revokedAt: now },
      { session: dbSession },
    );
    if (user.role === 'admin') {
      await recordAudit(
        {
          actorId: user.id,
          action: 'auth.password_reset',
          entity: 'user',
          entityId: user.id,
          summary: `${user.name} reset their password with an emailed link.`,
          ip: info.ip,
        },
        dbSession,
      );
    }
    await queuePasswordChangedEmail(user, now, dbSession);
    afterCommit(dbSession, () => realtime.disconnectUser(user.id));
  });
}

// The devices this account is signed in on: one entry per login that is still alive.
export async function listSessions(actor: {
  id: string;
  familyId: string;
}): Promise<DeviceSession[]> {
  const sessions = await SessionModel.find({
    userId: actor.id,
    revokedAt: null,
    expiresAt: { $gt: new Date() },
  })
    .sort({ createdAt: -1 })
    .lean();

  return sessions
    .map((session) => ({
      id: String(session._id),
      client: session.client,
      device: describeDevice(session.userAgent),
      ip: session.ip ?? null,
      signedInAt: session.signedInAt.toISOString(),
      // A session document is created each time the token is rotated, so its
      // creation time is the last time this device was active.
      lastUsedAt: session.createdAt.toISOString(),
      current: session.familyId === actor.familyId,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current));
}

// Signs one device out. That device's access token can still work until it
// expires (15 minutes at most), but it cannot get another one.
export async function revokeSession(actorId: string, sessionId: string): Promise<void> {
  // The user id is part of the query, so nobody can sign out someone else's device.
  const session = await SessionModel.findOne({ _id: sessionId, userId: actorId }).lean();
  if (!session) throw new AppError(404, 'NOT_FOUND', 'That device is no longer signed in.');
  await SessionModel.updateMany(
    { familyId: session.familyId, revokedAt: null },
    { revokedAt: new Date() },
  );
}
