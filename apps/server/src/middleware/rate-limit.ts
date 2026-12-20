import type { RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import { getEnv } from '../config/env.js';

interface LimitOptions {
  // How many requests one IP address may make...
  limit: number;
  // ...in this many minutes.
  windowMinutes: number;
  message: string;
  // Tests of other features turn limits off, or they would trip over each other.
  enabled?: boolean;
}

// Slows down guessing: after `limit` requests from one IP address in the window,
// the rest get 429 until the window ends. The counts live in this process's memory,
// which is right for a single API process.
export function createRateLimit({
  limit,
  windowMinutes,
  message,
  enabled = getEnv().NODE_ENV !== 'test',
}: LimitOptions): RequestHandler {
  if (!enabled) return (_req, _res, next) => next();

  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit,
    // Tell well-behaved clients how long to wait (the RateLimit and Retry-After headers).
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ error: { code: 'RATE_LIMITED', message } });
    },
  });
}
