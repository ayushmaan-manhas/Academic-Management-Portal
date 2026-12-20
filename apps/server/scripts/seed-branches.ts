// Adds seven DEMO branches, so the center finder
// and the map have something to show while the website is being built.
//
// Run it with `npm run seed:branches`. It is safe to run again: a branch that already
// exists (matched by its web address) is left exactly as it is, including any edits
// made in the admin portal.
//
// It also gives the demo branches made-up appointment hours, so the Book a visit page
// has times to offer. That happens only while no branch has any hours yet, so hours
// set in the admin portal are never touched.
//
// DEMO DATA: the addresses, phone numbers and timings below are made up. Replace or
// delete these branches in the admin portal (Branches) before the site goes live.
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { getEnv, loadDotEnvFile } from '../src/config/env.js';
import { addDemoBranches } from './demo-branches.js';

async function main(): Promise<void> {
  loadDotEnvFile();
  await connectDatabase(getEnv().MONGODB_URI);
  try {
    const { added, withHours, total } = await addDemoBranches();
    console.log(
      added > 0
        ? `Added ${added} demo ${added === 1 ? 'branch' : 'branches'}. There are now ${total} in all.`
        : `Nothing to add: the demo branches are already there (${total} branches in all).`,
    );
    console.log(
      withHours > 0
        ? `Gave ${withHours} demo ${withHours === 1 ? 'branch' : 'branches'} appointment hours.`
        : 'Appointment hours were left as they are.',
    );
    console.log('See them at http://localhost:5173/centers and book at http://localhost:5173/book');
  } finally {
    await disconnectDatabase();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
