import cron from 'node-cron';
import { logger } from '../lib/logger.js';
import { sendDueReminders } from '../modules/appointments/appointment.service.js';

// Work that happens by the clock, not because someone asked: "cron" jobs.
//
// A cron expression has five parts: minute, hour, day of month, month, day of week.
// "*/10 * * * *" means "every 10 minutes, every hour, every day". The scheduler runs
// inside the API process, so there is nothing extra to start.

export interface Scheduler {
  stop(): void;
}

export function startScheduler(): Scheduler {
  // Reminder emails go out about a day before a confirmed meeting. Looking every
  // 10 minutes means a reminder is never more than 10 minutes late. The task itself
  // decides what is due, so running it twice does no harm.
  const reminders = cron.schedule(
    '*/10 * * * *',
    () => {
      sendDueReminders()
        .then((sent) => {
          if (sent > 0) logger.info({ sent }, 'Queued appointment reminder emails');
        })
        .catch((err: unknown) => {
          logger.error({ err }, 'The appointment reminder task failed');
        });
    },
    { timezone: 'Asia/Kolkata' },
  );

  return {
    stop() {
      void reminders.stop();
    },
  };
}
