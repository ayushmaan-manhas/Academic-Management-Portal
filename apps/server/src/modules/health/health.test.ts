import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { startTestDatabase, stopTestDatabase } from '../../test/mongo.js';

// Supertest types the body as `any`; give it a safe shape before reading it.
type Envelope = { data?: unknown; error?: { code: string; message: string } };

describe('GET /api/v1/health', () => {
  beforeAll(async () => {
    await startTestDatabase();
  });

  afterAll(async () => {
    await stopTestDatabase();
  });

  it('reports the database connected as a replica set', async () => {
    const res = await request(createApp()).get('/api/v1/health');
    const body = res.body as Envelope;

    expect(res.status).toBe(200);
    expect(body.data).toEqual({
      status: 'ok',
      database: {
        connected: true,
        replicaSet: true,
        replicaSetName: expect.any(String) as unknown,
      },
    });
  });

  it('reports degraded with 503 when the database is not connected', async () => {
    await mongoose.disconnect();

    const res = await request(createApp()).get('/api/v1/health');
    const body = res.body as Envelope;

    expect(res.status).toBe(503);
    expect(body.data).toEqual({
      status: 'degraded',
      database: { connected: false, replicaSet: false, replicaSetName: null },
    });
  });

  it('answers unknown API routes with the error envelope', async () => {
    const res = await request(createApp()).get('/api/v1/nope');
    const body = res.body as Envelope;

    expect(res.status).toBe(404);
    expect(body.error?.code).toBe('NOT_FOUND');
  });
});
