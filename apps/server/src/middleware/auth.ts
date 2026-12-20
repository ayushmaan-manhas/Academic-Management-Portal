import type { Request, RequestHandler } from 'express';
import { AUTH_ERROR_CODES, type UserRole } from '@study-shack/shared';
import { verifyAccessToken } from '../lib/access-token.js';
import { AppError } from '../lib/app-error.js';
import { UserModel } from '../modules/users/user.model.js';

const unauthenticated = (): AppError =>
  new AppError(401, AUTH_ERROR_CODES.unauthenticated, 'Sign in to continue.');

interface RequireAuthOptions {
  // Someone who must change their password may only reach the routes that let them
  // do that (and sign out). Those routes set this to true.
  allowPasswordChangePending?: boolean;
}

export interface TokenHolder {
  id: string;
  role: UserRole;
  familyId: string;
  // When the token stops working, in seconds since 1970.
  expiresAt: number;
}

// Who an access token belongs to, if it is still good. Used by the API's routes and by
// the live connection (realtime/socket-server.ts), so both apply the same rules.
//
// The token alone proves who is calling. One small database read is added on top, so that
// a disabled account, or a token issued before the password changed, stops working at once
// instead of up to 15 minutes later.
export async function identifyToken(
  token: string,
  options: RequireAuthOptions = {},
): Promise<TokenHolder> {
  const claims = token ? await verifyAccessToken(token) : null;
  if (!claims) throw unauthenticated();

  const user = await UserModel.findById(claims.userId, {
    role: 1,
    status: 1,
    passwordChangedAt: 1,
    mustChangePassword: 1,
  }).lean();
  if (!user || user.status !== 'active') throw unauthenticated();

  // Token times are whole seconds, so compare in whole seconds.
  const changedAt = user.passwordChangedAt
    ? Math.floor(user.passwordChangedAt.getTime() / 1000)
    : 0;
  if (claims.issuedAt < changedAt) throw unauthenticated();

  if (user.mustChangePassword && !options.allowPasswordChangePending) {
    throw new AppError(
      403,
      AUTH_ERROR_CODES.passwordChangeRequired,
      'Choose a new password before you continue.',
    );
  }

  // The role comes from the database, not the token, in case it changed since the token was made.
  return {
    id: claims.userId,
    role: user.role,
    familyId: claims.familyId,
    expiresAt: claims.expiresAt,
  };
}

// Checks the `Authorization: Bearer <access token>` header and sets `req.user`.
export function requireAuth(options: RequireAuthOptions = {}): RequestHandler {
  return async (req, _res, next) => {
    const header = req.get('authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
    const holder = await identifyToken(token, options);
    req.user = { id: holder.id, role: holder.role, familyId: holder.familyId };
    next();
  };
}

// Use after requireAuth: lets only the listed roles through.
export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.user) throw unauthenticated();
    if (!roles.includes(req.user.role)) {
      throw new AppError(403, AUTH_ERROR_CODES.forbidden, 'You do not have access to this.');
    }
    next();
  };
}

// For controllers behind requireAuth: the signed-in user, guaranteed to be there.
export function currentUser(req: Request): NonNullable<Request['user']> {
  if (!req.user) throw unauthenticated();
  return req.user;
}
