import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { loadEnv } from '../config/env.js';
import { escapeHtml, passwordResetEmail } from '../lib/mail/templates.js';
import { describeDevice } from '../lib/request-info.js';
import { errorHandler } from './error-handler.js';
import { createRateLimit } from './rate-limit.js';
import { validate, validQuery } from './validate.js';

describe('createRateLimit', () => {
  it('answers 429 with the error envelope once the limit is used up', async () => {
    const app = express();
    app.get(
      '/limited',
      createRateLimit({ limit: 2, windowMinutes: 1, message: 'Slow down.', enabled: true }),
      (_req, res) => {
        res.json({ data: 'ok' });
      },
    );

    expect((await request(app).get('/limited')).status).toBe(200);
    expect((await request(app).get('/limited')).status).toBe(200);
    const third = await request(app).get('/limited');
    expect(third.status).toBe(429);
    expect(third.body).toEqual({ error: { code: 'RATE_LIMITED', message: 'Slow down.' } });
    expect(third.headers).toHaveProperty('retry-after');
  });
});

describe('validate', () => {
  const app = express();
  const schema = z.object({ page: z.coerce.number().int().min(1).default(1) });
  app.get('/items', validate({ query: schema }), (req, res) => {
    res.json({ data: validQuery<z.infer<typeof schema>>(req) });
  });
  app.use(errorHandler);

  it('hands the controller cleaned-up values', async () => {
    expect((await request(app).get('/items?page=3')).body).toEqual({ data: { page: 3 } });
    expect((await request(app).get('/items')).body).toEqual({ data: { page: 1 } });
  });

  it('answers 400 with the fields that are wrong', async () => {
    const res = await request(app).get('/items?page=zero');
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({
      error: { code: 'VALIDATION_ERROR', fields: { page: expect.any(Array) as unknown } },
    });
  });
});

describe('environment settings', () => {
  const base = {
    MONGODB_URI: 'mongodb://127.0.0.1:27017/x',
    JWT_ACCESS_SECRET: 'x'.repeat(32),
  };

  it('saves email to a folder by default and treats empty values as not set', () => {
    const env = loadEnv({ ...base, SMTP_USER: '', ADMIN_EMAIL: '   ' });
    expect(env.MAIL_TRANSPORT).toBe('file');
    expect(env.SMTP_USER).toBeUndefined();
    expect(env.ADMIN_EMAIL).toBeUndefined();
    expect(env.SMTP_HOST).toBe('smtp.gmail.com');
    expect(env.SMTP_PORT).toBe(465);
  });

  it('needs the SMTP login when MAIL_TRANSPORT=smtp', () => {
    expect(() => loadEnv({ ...base, MAIL_TRANSPORT: 'smtp' })).toThrow(
      /SMTP_USER: is required.*SMTP_PASS: is required/,
    );
    expect(() =>
      loadEnv({
        ...base,
        MAIL_TRANSPORT: 'smtp',
        SMTP_USER: 'academy@gmail.com',
        SMTP_PASS: 'abcd efgh ijkl mnop',
      }),
    ).not.toThrow();
  });

  it('refuses a short token secret', () => {
    expect(() => loadEnv({ ...base, JWT_ACCESS_SECRET: 'short' })).toThrow(/JWT_ACCESS_SECRET/);
  });
});

describe('email templates', () => {
  it('shows names as text, never as HTML', () => {
    expect(escapeHtml(`<b>"Tom" & 'Jerry'</b>`)).toBe(
      '&lt;b&gt;&quot;Tom&quot; &amp; &#39;Jerry&#39;&lt;/b&gt;',
    );

    const email = passwordResetEmail({
      to: ['parent@example.com'],
      name: '<script>alert(1)</script>',
      username: 'riya',
      link: 'http://localhost:5173/reset-password/abc',
      minutes: 30,
    });
    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain('&lt;script&gt;');
    expect(email.html).toContain('href="http://localhost:5173/reset-password/abc"');
    expect(email.text).toContain('http://localhost:5173/reset-password/abc');
    expect(email.text).toContain('30 minutes');
  });
});

describe('describeDevice', () => {
  it('turns a User-Agent into a label people recognise', () => {
    const chromeWindows =
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
    const safariIphone =
      'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1';

    expect(describeDevice(chromeWindows)).toBe('Chrome on Windows');
    expect(describeDevice(safariIphone)).toBe('Safari on iOS');
    expect(describeDevice('')).toBe('Unknown device');
  });
});
