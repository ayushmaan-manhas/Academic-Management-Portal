// Creates or updates the admin login (the teacher's account) from the values in .env.
// Used by `npm run seed:admin` and by `npm run seed`.
import { newPasswordSchema, usernameSchema } from '@study-shack/shared';
import { z } from 'zod';
import { getEnv } from '../src/config/env.js';
import { hashPassword } from '../src/lib/password.js';
import { recordAudit } from '../src/modules/audit/audit.service.js';
import { SessionModel } from '../src/modules/auth/session.model.js';
import { UserModel, type UserDocument } from '../src/modules/users/user.model.js';

const adminSchema = z.object({
  username: usernameSchema,
  password: newPasswordSchema,
  name: z.string().trim().min(1).default('Admin'),
  email: z.email().optional(),
});

export interface AdminLoginResult {
  admin: UserDocument;
  created: boolean;
  hasEmail: boolean;
}

// The database must be connected already. Throws, naming the values to fix, when the
// ADMIN_ values in .env are missing or not allowed.
export async function upsertAdminLogin(): Promise<AdminLoginResult> {
  const env = getEnv();
  const parsed = adminSchema.safeParse({
    username: env.ADMIN_USERNAME ?? '',
    password: env.ADMIN_PASSWORD ?? '',
    name: env.ADMIN_NAME,
    email: env.ADMIN_EMAIL,
  });
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `ADMIN_${String(issue.path[0]).toUpperCase()}: ${issue.message}`)
      .join('\n  ');
    throw new Error(`Check these values in .env:\n  ${problems}`);
  }
  const admin = parsed.data;

  const existing = await UserModel.findOne({ username: admin.username });
  if (existing && existing.role !== 'admin') {
    throw new Error(
      `The username "${admin.username}" belongs to a student. Choose another ADMIN_USERNAME.`,
    );
  }

  const passwordHash = await hashPassword(admin.password);
  const now = new Date();

  if (existing) {
    existing.passwordHash = passwordHash;
    existing.passwordChangedAt = now;
    existing.name = admin.name;
    existing.email = admin.email ?? existing.email ?? null;
    existing.status = 'active';
    existing.failedLogins = 0;
    existing.lockedUntil = null;
    await existing.save();
    // A changed password signs every device out.
    await SessionModel.updateMany({ userId: existing._id, revokedAt: null }, { revokedAt: now });
    await recordAudit({
      actorId: null,
      action: 'user.admin_seeded',
      entity: 'user',
      entityId: existing.id,
      summary: `The seed script updated the admin login "${admin.username}".`,
    });
    return { admin: existing, created: false, hasEmail: Boolean(existing.email) };
  }

  const created = await UserModel.create({
    role: 'admin',
    username: admin.username,
    passwordHash,
    name: admin.name,
    email: admin.email ?? null,
    status: 'active',
    passwordChangedAt: now,
  });
  await recordAudit({
    actorId: null,
    action: 'user.admin_seeded',
    entity: 'user',
    entityId: created.id,
    summary: `The seed script created the admin login "${admin.username}".`,
  });
  return { admin: created, created: true, hasEmail: Boolean(created.email) };
}
