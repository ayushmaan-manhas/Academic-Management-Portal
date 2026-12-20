import mongoose from 'mongoose';
import type { HealthReport } from '@study-shack/shared';
import { logger } from '../../lib/logger.js';

// Reports whether the database is reachable and whether it is a replica set.
// A replica set is required because multi-document transactions need one.
export async function getHealthReport(): Promise<HealthReport> {
  const db = mongoose.connection.db;
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected || !db) {
    return disconnected();
  }

  try {
    // "hello" is a cheap admin command. On a replica set its reply includes setName.
    const hello = await db.admin().command({ hello: 1 });
    const replicaSetName = typeof hello['setName'] === 'string' ? hello['setName'] : null;
    return {
      status: replicaSetName ? 'ok' : 'degraded',
      database: { connected: true, replicaSet: replicaSetName !== null, replicaSetName },
    };
  } catch (err) {
    logger.warn({ err }, 'Health check could not reach the database');
    return disconnected();
  }
}

function disconnected(): HealthReport {
  return {
    status: 'degraded',
    database: { connected: false, replicaSet: false, replicaSetName: null },
  };
}
