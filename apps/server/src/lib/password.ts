import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getEnv } from '../config/env.js';

// bcrypt is slow on purpose: each guess costs an attacker real time.
// Cost 12 is about a quarter of a second per check. Tests use a low cost to stay fast.
function cost(): number {
  return getEnv().NODE_ENV === 'test' ? 4 : 12;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, cost());
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

let dummyHash: Promise<string> | undefined;

// Run when the username does not exist, so "no such user" takes as long as
// "wrong password" and the response time gives nothing away.
export async function verifyAgainstDummy(password: string): Promise<void> {
  dummyHash ??= hashPassword('a-password-nobody-has');
  await bcrypt.compare(password, await dummyHash);
}

// Letters and digits that are hard to mix up when read aloud or copied from paper:
// no 0 and O, no 1, l and I.
const CLEAR_CHARACTERS = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

// A password the admin hands to a student, who must replace it at their first sign-in:
// three groups of four, such as "Kx7m-Tq4p-Wn9c". It comes from the operating system's
// secure random source, never from Math.random(), whose output can be predicted.
export function generateTemporaryPassword(): string {
  const group = (): string =>
    Array.from({ length: 4 }, () => CLEAR_CHARACTERS[randomInt(CLEAR_CHARACTERS.length)]).join('');
  return [group(), group(), group()].join('-');
}
