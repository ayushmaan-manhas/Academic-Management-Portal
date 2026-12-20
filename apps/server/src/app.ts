import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { getEnv } from './config/env.js';
import { publicStorageDir } from './lib/files.js';
import { logger } from './lib/logger.js';
import { errorHandler } from './middleware/error-handler.js';
import { createAppointmentRouter } from './modules/appointments/appointment.routes.js';
import { createAttendanceRouter } from './modules/attendance/attendance.routes.js';
import { createDashboardRouter } from './modules/dashboard/dashboard.routes.js';
import { createAuditRouter } from './modules/audit/audit.routes.js';
import { createAuthRouter } from './modules/auth/auth.routes.js';
import { createBranchRouter } from './modules/branches/branch.routes.js';
import { createCourseRouter } from './modules/courses/course.routes.js';
import { createContactRouter } from './modules/contact/contact.routes.js';
import { createFeeRouter } from './modules/fees/fee.routes.js';
import { createGeocoder, type Geocoder } from './modules/geocode/geocode.service.js';
import { healthRouter } from './modules/health/health.routes.js';
import { createNotificationRouter } from './modules/notifications/notification.routes.js';
import { createPublicRouter } from './modules/public/public.routes.js';
import { createPushRouter } from './modules/push/push.routes.js';
import { createRuleRouter } from './modules/rules/rule.routes.js';
import { createStudentRouter } from './modules/students/student.routes.js';
import { createMeRouter } from './modules/users/me.routes.js';

interface AppOptions {
  // Tests pass a fake, so they never call the real place-search service.
  geocoder?: Geocoder;
}

// Builds the Express app. It does not connect to the database or listen on a port,
// so tests can create it directly.
export function createApp(options: AppOptions = {}) {
  const env = getEnv();
  const app = express();
  app.disable('x-powered-by');
  // Behind a reverse proxy the visitor's address is in a header; this says how far to trust it.
  app.set('trust proxy', env.TRUST_PROXY);

  // Sets a group of security headers (no sniffing, no framing, and so on).
  app.use(helmet());
  // Browsers block one site from calling another's API unless the API allows it.
  // Only our own website is allowed, and it may send the refresh cookie.
  app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
  app.use(
    pinoHttp({
      logger,
      // Never write tokens or cookies to the log.
      redact: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
    }),
  );
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  // Branch photos, the only uploads that anyone may see. The files never change (a new
  // upload gets a new random name), so browsers may keep them for a long time.
  app.use(
    '/uploads',
    express.static(publicStorageDir(), {
      index: false,
      maxAge: '30d',
      immutable: true,
      setHeaders: (res) => {
        // helmet's default lets only this same site load a file. The mobile app and a
        // website on another address need the photos too.
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      },
    }),
  );
  app.use('/uploads', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'This file was not found.' } });
  });

  app.use('/api/v1', healthRouter);
  app.use('/api/v1', createAuthRouter());
  app.use('/api/v1', createMeRouter());
  app.use('/api/v1', createAuditRouter());
  app.use('/api/v1', createPublicRouter(options.geocoder ?? createGeocoder()));
  app.use('/api/v1', createBranchRouter());
  app.use('/api/v1', createContactRouter());
  app.use('/api/v1', createAppointmentRouter());
  app.use('/api/v1', createCourseRouter());
  app.use('/api/v1', createStudentRouter());
  app.use('/api/v1', createFeeRouter());
  app.use('/api/v1', createAttendanceRouter());
  app.use('/api/v1', createRuleRouter());
  app.use('/api/v1', createDashboardRouter());
  app.use('/api/v1', createNotificationRouter());
  app.use('/api/v1', createPushRouter());

  // Anything under /api/v1 that no route matched.
  app.use('/api/v1', (req, res) => {
    res.status(404).json({
      error: { code: 'NOT_FOUND', message: `No route for ${req.method} ${req.path}` },
    });
  });

  app.use(errorHandler);
  return app;
}
