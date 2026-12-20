import mongoose, { type ClientSession } from 'mongoose';
import { logger } from './logger.js';

// Work to do once a transaction has really been saved, such as telling open browsers
// about it. It is kept per transaction, and thrown away if the transaction fails.
const afterCommitTasks = new WeakMap<ClientSession, Array<() => void>>();

// Runs `task` after the transaction of `session` is saved. Without a session there is
// no transaction to wait for, and the task runs at once.
//
// Use it for anything that must not happen for a change that was rolled back: a live
// update sent to a browser cannot be taken back.
export function afterCommit(session: ClientSession | undefined, task: () => void): void {
  if (!session) {
    task();
    return;
  }
  const tasks = afterCommitTasks.get(session);
  if (tasks) tasks.push(task);
  else afterCommitTasks.set(session, [task]);
}

// Runs several writes as one unit: either all of them happen, or none do.
// Pass the `session` to every query inside, or that query runs outside the transaction.
// MongoDB only supports this on a replica set, which is why local MongoDB runs as one.
//
// If two transactions touch the same document, MongoDB aborts one and the driver
// runs `work` again, so `work` must be safe to repeat (no emails, no outside calls).
// For those, use `afterCommit`.
export async function withTransaction<T>(work: (session: ClientSession) => Promise<T>): Promise<T> {
  let result: T | undefined;
  let finished = false;
  let tasks: Array<() => void> = [];
  await mongoose.connection.transaction(async (session) => {
    // A repeated attempt starts with an empty list: the first attempt's tasks belong
    // to writes that were undone.
    afterCommitTasks.set(session, []);
    result = await work(session);
    tasks = afterCommitTasks.get(session) ?? [];
    finished = true;
  });
  if (!finished) throw new Error('The transaction ended without running.');
  for (const task of tasks) {
    try {
      task();
    } catch (err) {
      // The data is saved. A failed live update must not turn that into an error.
      logger.error({ err }, 'A task after a transaction failed');
    }
  }
  return result as T;
}
