import mongoose from 'mongoose';
import { MongoMemoryReplSet } from 'mongodb-memory-server';

// Test helper: starts a throwaway MongoDB replica set in memory and connects Mongoose to it.
// Transactions work here because it is a replica set, the same as the real database.
let replSet: MongoMemoryReplSet | undefined;

export async function startTestDatabase(): Promise<void> {
  replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
  await mongoose.connect(replSet.getUri());
}

export async function stopTestDatabase(): Promise<void> {
  await mongoose.disconnect();
  await replSet?.stop();
  replSet = undefined;
}
