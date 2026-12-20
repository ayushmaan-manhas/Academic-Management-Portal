import mongoose from 'mongoose';

// Connects Mongoose to MongoDB. Transactions need a replica set, which is checked by the health route.
export async function connectDatabase(uri: string): Promise<void> {
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5_000 });
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}
