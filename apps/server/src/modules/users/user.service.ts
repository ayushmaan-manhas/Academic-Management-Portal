import type { AuthUser, UpdatePreferencesInput } from '@study-shack/shared';
import type { Types } from 'mongoose';
import { AppError } from '../../lib/app-error.js';
import { StudentModel } from '../students/student.model.js';
import { UserModel, type User } from './user.model.js';

// The user as the API returns it. It never includes the password hash.
export function toAuthUser(user: User & { _id: unknown }): AuthUser {
  return {
    id: String(user._id),
    role: user.role,
    username: user.username,
    name: user.name,
    email: user.email ?? null,
    mustChangePassword: user.mustChangePassword,
    preferences: {
      theme: user.preferences.theme,
      reduceMotion: user.preferences.reduceMotion,
    },
  };
}

type AccountHolder = Pick<User, 'role' | 'email'> & { _id: Types.ObjectId };

async function parentEmailOf(user: AccountHolder): Promise<string | null> {
  if (user.role !== 'student') return null;
  const student = await StudentModel.findOne({ userId: user._id }, { 'parent.email': 1 }).lean();
  return student?.parent.email ?? null;
}

// Where to send notices about this account, such as "your password was changed":
// the account's own address and, for a student, the parent's too.
export async function accountEmails(user: AccountHolder): Promise<string[]> {
  const parentEmail = await parentEmailOf(user);
  return [...new Set([user.email, parentEmail].filter((email): email is string => Boolean(email)))];
}

// Where a password-reset link goes: the account's own address, or the parent's when
// a student has none. One address only, so the link exists in as few inboxes as possible.
export async function resetLinkEmails(user: AccountHolder): Promise<string[]> {
  if (user.email) return [user.email];
  const parentEmail = await parentEmailOf(user);
  return parentEmail ? [parentEmail] : [];
}

// The admins to tell when something needs their attention.
export async function adminEmailAddresses(): Promise<string[]> {
  const admins = await UserModel.find(
    { role: 'admin', status: 'active', email: { $type: 'string' } },
    { email: 1 },
  ).lean();
  return admins.flatMap((admin) => (admin.email ? [admin.email] : []));
}

export async function updatePreferences(
  userId: string,
  input: UpdatePreferencesInput,
): Promise<AuthUser> {
  const changes: Record<string, unknown> = {};
  if (input.theme !== undefined) changes['preferences.theme'] = input.theme;
  if (input.reduceMotion !== undefined) changes['preferences.reduceMotion'] = input.reduceMotion;

  const user = await UserModel.findByIdAndUpdate(
    userId,
    { $set: changes },
    { returnDocument: 'after' },
  ).lean();
  if (!user) throw new AppError(404, 'NOT_FOUND', 'That account no longer exists.');
  return toAuthUser(user);
}
