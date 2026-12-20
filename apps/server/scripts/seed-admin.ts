// Creates the admin login (the teacher's account) from the values in .env:
//
//   ADMIN_USERNAME, ADMIN_PASSWORD   required
//   ADMIN_NAME, ADMIN_EMAIL          optional
//
// Run it with `npm run seed:admin`. Running it again updates the same account,
// which is also how to set a new password if the admin is locked out with no email.
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { getEnv, loadDotEnvFile } from '../src/config/env.js';
import { upsertAdminLogin } from './admin-login.js';

async function main(): Promise<void> {
  loadDotEnvFile();
  await connectDatabase(getEnv().MONGODB_URI);
  try {
    const { admin, created, hasEmail } = await upsertAdminLogin();
    console.log(
      created
        ? `Created the admin login "${admin.username}".`
        : `Updated the admin login "${admin.username}" with the password from .env.`,
    );
    if (!hasEmail) {
      console.log(
        'Note: ADMIN_EMAIL is empty, so "Forgot password" cannot email this account. ' +
          'Set it in .env and run this again, or reset the password by running this script.',
      );
    }
    console.log('Sign in at http://localhost:5173/sign-in');
  } finally {
    await disconnectDatabase();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
