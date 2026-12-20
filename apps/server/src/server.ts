import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/db.js';
import { getEnv, loadDotEnvFile } from './config/env.js';
import { startScheduler } from './jobs/scheduler.js';
import { createWorker } from './jobs/worker.js';
import { logger } from './lib/logger.js';
import { createMailer } from './lib/mail/mailer.js';
import { createPusher } from './lib/push/pusher.js';
import { getHealthReport } from './modules/health/health.service.js';
import { attachRealtime } from './realtime/socket-server.js';

async function main(): Promise<void> {
  loadDotEnvFile();
  const env = getEnv();
  logger.level = env.LOG_LEVEL;

  await connectDatabase(env.MONGODB_URI);
  const report = await getHealthReport();
  if (!report.database.replicaSet) {
    logger.warn('MongoDB is not a replica set. Transactions will fail until it is.');
  }

  const server = createApp().listen(env.PORT, () => {
    logger.info({ port: env.PORT }, 'API listening');
  });

  // Live updates (Socket.io) share the API's port: see realtime/socket-server.ts.
  const live = attachRealtime(server);

  // The worker for emails and push notifications runs inside the API process and checks the queue every 2 seconds.
  const pusher = createPusher(env);
  const worker = createWorker({ mailer: createMailer(env), pusher });
  worker.start();
  logger.info(
    env.MAIL_TRANSPORT === 'smtp'
      ? `Emails are sent through ${env.SMTP_HOST}`
      : 'Emails are saved to apps/server/storage/mail and logged, not sent (MAIL_TRANSPORT=file)',
  );

  logger.info(
    pusher
      ? 'Push notifications are on'
      : 'Push notifications are off: no VAPID_ keys in .env (npm run push:keys makes them)',
  );

  // Timed work, such as appointment reminders (see jobs/scheduler.ts).
  const scheduler = startScheduler();

  const shutdown = (): void => {
    logger.info('Shutting down');
    scheduler.stop();
    // Closing the live connections first lets the HTTP server finish closing.
    void live.close();
    server.close(() => {
      void worker
        .stop()
        .then(() => disconnectDatabase())
        .finally(() => process.exit(0));
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err: unknown) => {
  // Log a short reason instead of the whole error object, which is very long for database errors.
  const reason = err instanceof Error ? err.message : String(err);
  const hint =
    err instanceof Error && err.name === 'MongooseServerSelectionError'
      ? 'Is MongoDB running, and does MONGODB_URI in .env point to it? See README, "MongoDB on Windows".'
      : undefined;
  logger.fatal({ reason, ...(hint ? { hint } : {}) }, 'Failed to start the API');
  process.exit(1);
});
