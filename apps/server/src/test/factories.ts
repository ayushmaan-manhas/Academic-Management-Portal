import type { Express } from 'express';
import request from 'supertest';
import type { AuthSession } from '@study-shack/shared';
import { hashPassword } from '../lib/password.js';
import { BranchModel, type Branch, type BranchDocument } from '../modules/branches/branch.model.js';
import { UserModel, type User, type UserDocument } from '../modules/users/user.model.js';

// Supertest types the body as `any`; give it a safe shape before reading it.
export interface Envelope<T = unknown> {
  data?: T;
  meta?: { page: number; limit: number; total: number };
  error?: { code: string; message: string; fields?: Record<string, string[]> };
}

export const TEST_PASSWORD = 'correct-horse-9';

let counter = 0;

// Creates a user straight in the database. Students cannot register until Phase 6,
// and tests need users in every state.
export async function createUser(
  overrides: Partial<User> & { password?: string } = {},
): Promise<UserDocument> {
  counter += 1;
  const { password = TEST_PASSWORD, ...rest } = overrides;
  return UserModel.create({
    role: 'student',
    username: `user${counter}`,
    name: `Test User ${counter}`,
    email: `user${counter}@example.com`,
    status: 'active',
    passwordHash: await hashPassword(password),
    ...rest,
  });
}

export interface SignedIn {
  session: AuthSession;
  accessToken: string;
  // The `ss_refresh=...` pair, ready for a Cookie header.
  cookie: string;
  // Just the token inside the cookie.
  refreshToken: string;
}

// Reads the refresh cookie out of a response's Set-Cookie header.
export function refreshCookieOf(res: request.Response): string | undefined {
  const header = res.headers['set-cookie'] as string | string[] | undefined;
  const lines = Array.isArray(header) ? header : header ? [header] : [];
  const line = lines.find((entry) => entry.startsWith('ss_refresh='));
  return line?.split(';')[0];
}

export async function signIn(
  app: Express,
  username: string,
  password: string = TEST_PASSWORD,
): Promise<SignedIn> {
  const res = await request(app).post('/api/v1/auth/login').send({ username, password });
  const body = res.body as Envelope<AuthSession>;
  const cookie = refreshCookieOf(res);
  if (res.status !== 200 || !body.data || !cookie) {
    throw new Error(`Sign-in failed in a test: ${res.status} ${JSON.stringify(res.body)}`);
  }
  return {
    session: body.data,
    accessToken: body.data.accessToken,
    cookie,
    refreshToken: cookie.slice('ss_refresh='.length),
  };
}

export const bearer = (token: string): { Authorization: string } => ({
  Authorization: `Bearer ${token}`,
});

// Signs in a fresh admin and returns the access token.
export async function adminToken(app: Express): Promise<string> {
  const admin = await createUser({ role: 'admin' });
  return (await signIn(app, admin.username)).accessToken;
}

let branchCounter = 0;

// Creates a branch straight in the database. Pass `at` as { lat, lng }; the GeoJSON
// order ([lng, lat]) is handled here.
export async function createBranch(
  overrides: Partial<Omit<Branch, 'location' | 'address'>> & {
    at?: { lat: number; lng: number };
    city?: string;
  } = {},
): Promise<BranchDocument> {
  branchCounter += 1;
  const { at = { lat: 30.7412, lng: 76.7824 }, city = 'Chandigarh', ...rest } = overrides;
  return BranchModel.create({
    name: `Branch ${branchCounter}`,
    slug: `branch-${branchCounter}`,
    address: { line1: 'SCO 1', area: 'Sector 17', city, state: 'Chandigarh', pincode: '160017' },
    cityKey: city.toLowerCase(),
    location: { type: 'Point', coordinates: [at.lng, at.lat] },
    phone: '9000000001',
    isActive: true,
    ...rest,
  });
}
