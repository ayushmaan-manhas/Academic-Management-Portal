import { jwtVerify, SignJWT } from 'jose';
import { userRoleSchema, type UserRole } from '@study-shack/shared';
import { getEnv } from '../config/env.js';

// The access token is a JWT: a small signed note saying "this is user X, with role Y".
// The server checks the signature instead of looking anything up, so it is fast.
// It lasts 15 minutes; the refresh token (see auth.service.ts) gets a new one.

export const ACCESS_TOKEN_SECONDS = 15 * 60;
const ISSUER = 'study-shack';

export interface AccessTokenClaims {
  userId: string;
  role: UserRole;
  // The login (token family) this token belongs to, so "this device" can be recognised.
  familyId: string;
  // When the token was issued, in seconds since 1970.
  issuedAt: number;
  // When it stops working, in seconds since 1970.
  expiresAt: number;
}

function secret(): Uint8Array {
  return new TextEncoder().encode(getEnv().JWT_ACCESS_SECRET);
}

export async function signAccessToken(
  claims: Omit<AccessTokenClaims, 'issuedAt' | 'expiresAt'>,
  // A shorter life than the usual 15 minutes, for tests of what happens at the end.
  options: { expiresInSeconds?: number } = {},
): Promise<string> {
  return new SignJWT({ role: claims.role, fid: claims.familyId })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.userId)
    .setIssuer(ISSUER)
    .setIssuedAt()
    .setExpirationTime(`${options.expiresInSeconds ?? ACCESS_TOKEN_SECONDS}s`)
    .sign(secret());
}

// Returns the claims, or null when the token is missing, altered, expired or malformed.
export async function verifyAccessToken(token: string): Promise<AccessTokenClaims | null> {
  try {
    const { payload } = await jwtVerify(token, secret(), {
      issuer: ISSUER,
      algorithms: ['HS256'],
    });
    const role = userRoleSchema.safeParse(payload.role);
    if (
      !role.success ||
      !payload.sub ||
      typeof payload.fid !== 'string' ||
      !payload.iat ||
      !payload.exp
    ) {
      return null;
    }
    return {
      userId: payload.sub,
      role: role.data,
      familyId: payload.fid,
      issuedAt: payload.iat,
      expiresAt: payload.exp,
    };
  } catch {
    return null;
  }
}
