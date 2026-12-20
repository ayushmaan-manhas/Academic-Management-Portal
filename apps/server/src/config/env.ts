import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

// A line such as `SMTP_USER=` in .env arrives as an empty string. Treat it as "not set".
const optionalString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().trim().optional(),
);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(4000),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    MONGODB_URI: z.string().startsWith('mongodb://').or(z.string().startsWith('mongodb+srv://')),

    // Where the website runs. Used for CORS and for the links inside emails.
    WEB_ORIGIN: z.url().default('http://localhost:5173'),
    // How many reverse proxies sit in front of the API (0 when it is reached directly).
    // It decides whether the visitor's IP is read from the X-Forwarded-For header.
    TRUST_PROXY: z.coerce.number().int().min(0).default(0),

    // Signs the 15-minute access tokens. Anyone who knows it can forge a login, so keep it secret.
    JWT_ACCESS_SECRET: z.string().min(32, 'must be at least 32 characters'),

    // Where uploads and dev mail are kept. Defaults to apps/server/storage. Tests point it
    // at a temporary folder.
    STORAGE_DIR: optionalString,

    // The address search behind "area or PIN code". Nominatim is OpenStreetMap's free
    // geocoder. Its rules ask every app to name itself in the User-Agent header.
    GEOCODER_URL: z.url().default('https://nominatim.openstreetmap.org/search'),
    GEOCODER_USER_AGENT: z
      .string()
      .trim()
      .min(1)
      .default('TheStudyShack/0.1 (tuition academy website)'),

    // Read only by `npm run seed:admin`.
    ADMIN_USERNAME: optionalString,
    ADMIN_PASSWORD: optionalString,
    ADMIN_NAME: optionalString,
    ADMIN_EMAIL: optionalString,

    // 'file' saves each email to apps/server/storage/mail and logs it. 'smtp' really sends it.
    MAIL_TRANSPORT: z.enum(['file', 'smtp']).default('file'),
    MAIL_FROM_NAME: z.string().trim().min(1).default('The Study Shack'),
    // Defaults to SMTP_USER, which is what Gmail expects.
    MAIL_FROM_ADDRESS: optionalString,
    SMTP_HOST: z.string().trim().min(1).default('smtp.gmail.com'),
    SMTP_PORT: z.coerce.number().int().positive().default(465),
    SMTP_USER: optionalString,
    SMTP_PASS: optionalString,

    // Push notifications (Web Push). Set all three, or none: without them push is off.
    // `npm run push:keys` makes a key pair. The subject tells the push services who to
    // write to about this server: `mailto:` and an address, or an https:// web address.
    VAPID_PUBLIC_KEY: optionalString,
    VAPID_PRIVATE_KEY: optionalString,
    VAPID_SUBJECT: optionalString,
  })
  .superRefine((env, ctx) => {
    const vapid = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'] as const;
    if (vapid.some((key) => env[key])) {
      for (const key of vapid) {
        if (!env[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: 'is required when the other VAPID_ values are set',
          });
        }
      }
      if (env.VAPID_SUBJECT && !/^(mailto:.+@.+|https:\/\/.+)/.test(env.VAPID_SUBJECT)) {
        ctx.addIssue({
          code: 'custom',
          path: ['VAPID_SUBJECT'],
          message: 'must start with mailto: or https://',
        });
      }
    }

    if (env.MAIL_TRANSPORT !== 'smtp') return;
    for (const key of ['SMTP_USER', 'SMTP_PASS'] as const) {
      if (!env[key]) {
        ctx.addIssue({
          code: 'custom',
          path: [key],
          message: 'is required when MAIL_TRANSPORT=smtp',
        });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

// Reads the repo-root .env file into process.env (Node has this built in, so no dotenv package).
export function loadDotEnvFile(): void {
  // This file lives at apps/server/src/config, so the repo root is four folders up.
  const envPath = fileURLToPath(new URL('../../../../.env', import.meta.url));
  if (existsSync(envPath)) {
    process.loadEnvFile(envPath);
  }
}

// Checks the environment against the schema. Throws with a readable list of problems.
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment variables: ${problems}. Compare .env with .env.example.`);
  }
  return parsed.data;
}

let cached: Env | undefined;

// The checked environment, read once. Code anywhere in the server calls this for its settings.
export function getEnv(): Env {
  cached ??= loadEnv();
  return cached;
}

// Tests change process.env and then call this so the next getEnv() reads it again.
export function resetEnvCache(): void {
  cached = undefined;
}
