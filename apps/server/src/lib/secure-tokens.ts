import { createHash, randomBytes, randomUUID } from 'node:crypto';

// Refresh tokens, password-reset tokens and (later) appointment links are long random strings.
// The database stores only their SHA-256 hash, so a leaked database cannot be used to sign in.
// A fast hash is fine here because the tokens are random and far too long to guess. Passwords
// are different: people choose them, so they get bcrypt, which is slow on purpose.

export function randomToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function randomId(): string {
  return randomUUID();
}
