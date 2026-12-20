import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { resetEnvCache } from '../config/env.js';
import { logger } from '../lib/logger.js';

// Settings for tests. They never read the real .env file.
process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = 'mongodb://127.0.0.1:27017/unused-in-tests';
process.env.JWT_ACCESS_SECRET = 'test-secret-that-is-at-least-32-characters-long';
process.env.WEB_ORIGIN = 'http://localhost:5173';
process.env.MAIL_TRANSPORT = 'file';
// Uploads made by tests go to a throwaway folder, never to apps/server/storage.
process.env.STORAGE_DIR = mkdtempSync(path.join(tmpdir(), 'study-shack-test-'));
resetEnvCache();

// Keep test output readable: no request logs while tests run.
logger.level = 'silent';
