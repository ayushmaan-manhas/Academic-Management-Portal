import { z } from 'zod';

// Enums are defined once here and used by the server, the website and the mobile app.

export const USER_ROLES = ['admin', 'student'] as const;
export const userRoleSchema = z.enum(USER_ROLES);
export type UserRole = z.infer<typeof userRoleSchema>;

export const USER_STATUSES = ['pending', 'active', 'rejected', 'disabled'] as const;
export const userStatusSchema = z.enum(USER_STATUSES);
export type UserStatus = z.infer<typeof userStatusSchema>;

export const THEME_CHOICES = ['system', 'dark', 'light'] as const;
export const themeChoiceSchema = z.enum(THEME_CHOICES);
export type ThemeChoice = z.infer<typeof themeChoiceSchema>;

// Every login comes from a browser. (The installed app is the website: a PWA.)
export const CLIENT_KINDS = ['web'] as const;
export type ClientKind = (typeof CLIENT_KINDS)[number];

// Limits, shared so that forms and the server agree.
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;
export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 128;
export const MAX_FAILED_LOGINS = 5;
export const LOCKOUT_MINUTES = 15;
export const RESET_LINK_MINUTES = 30;

// A username as it is stored: lowercase letters, digits, dots and underscores.
export const usernameSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(USERNAME_MIN, `Use at least ${USERNAME_MIN} characters.`)
  .max(USERNAME_MAX, `Use at most ${USERNAME_MAX} characters.`)
  .regex(/^[a-z0-9._]+$/, 'Use letters, numbers, dots and underscores only, with no spaces.');

// A new password. Signing in does not use this, so older passwords keep working if the rule changes.
export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters.`);

export const loginSchema = z.object({
  // Trimmed and lowercased, but not checked against the username rule: a wrong
  // username should get the same "wrong username or password" answer as a wrong password.
  username: z.string().trim().toLowerCase().min(1, 'Enter your username.').max(100),
  password: z.string().min(1, 'Enter your password.').max(PASSWORD_MAX),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const forgotPasswordSchema = z.object({
  username: z.string().trim().toLowerCase().min(1, 'Enter your username.').max(100),
});
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  token: z.string().min(20).max(200),
  password: newPasswordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Enter your current password.').max(PASSWORD_MAX),
    newPassword: newPasswordSchema,
  })
  .refine((value) => value.newPassword !== value.currentPassword, {
    path: ['newPassword'],
    message: 'Choose a password that is different from the current one.',
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const preferencesSchema = z.object({
  theme: themeChoiceSchema,
  reduceMotion: z.boolean(),
});
export type Preferences = z.infer<typeof preferencesSchema>;

// PATCH /me/preferences: send only what changed.
export const updatePreferencesSchema = preferencesSchema
  .partial()
  .refine((value) => Object.keys(value).length > 0, { message: 'Send at least one preference.' });
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;

// The signed-in user, as the API returns it. It never includes the password hash.
export const authUserSchema = z.object({
  id: z.string(),
  role: userRoleSchema,
  username: z.string(),
  name: z.string(),
  email: z.string().nullable(),
  mustChangePassword: z.boolean(),
  preferences: preferencesSchema,
});
export type AuthUser = z.infer<typeof authUserSchema>;

// What login and refresh return. The refresh token is not here: it travels in an
// httpOnly cookie that JavaScript cannot read.
export const authSessionSchema = z.object({
  accessToken: z.string(),
  // Seconds until the access token expires.
  expiresIn: z.number(),
  user: authUserSchema,
});
export type AuthSession = z.infer<typeof authSessionSchema>;

// One signed-in device, for the "Devices" list.
export const deviceSessionSchema = z.object({
  id: z.string(),
  client: z.enum(CLIENT_KINDS),
  // A short description such as "Chrome on Windows".
  device: z.string(),
  ip: z.string().nullable(),
  signedInAt: z.string(),
  lastUsedAt: z.string(),
  current: z.boolean(),
});
export type DeviceSession = z.infer<typeof deviceSessionSchema>;

// Error codes the sign-in screen explains in its own words.
export const AUTH_ERROR_CODES = {
  invalidCredentials: 'INVALID_CREDENTIALS',
  locked: 'ACCOUNT_LOCKED',
  pending: 'ACCOUNT_PENDING',
  rejected: 'ACCOUNT_REJECTED',
  disabled: 'ACCOUNT_DISABLED',
  passwordChangeRequired: 'PASSWORD_CHANGE_REQUIRED',
  resetLinkInvalid: 'RESET_LINK_INVALID',
  unauthenticated: 'UNAUTHENTICATED',
  forbidden: 'FORBIDDEN',
} as const;

// How strong a new password looks, from 0 (very weak) to 4 (strong).
// It is a guide for the person typing, not a rule: only the length is enforced.
export function passwordStrength(password: string): 0 | 1 | 2 | 3 | 4 {
  if (password.length === 0) return 0;
  let score = 0;
  if (password.length >= PASSWORD_MIN) score += 1;
  if (password.length >= 12) score += 1;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((kind) =>
    kind.test(password),
  ).length;
  if (kinds >= 2) score += 1;
  if (kinds >= 3) score += 1;
  // A long password of one repeated character is still weak.
  if (new Set(password).size <= 2) score = Math.min(score, 1);
  if (password.length < PASSWORD_MIN) score = Math.min(score, 1);
  return Math.min(score, 4) as 0 | 1 | 2 | 3 | 4;
}
