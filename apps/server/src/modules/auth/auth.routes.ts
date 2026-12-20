import { Router } from 'express';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  resetPasswordSchema,
} from '@study-shack/shared';
import { requireAuth } from '../../middleware/auth.js';
import { createRateLimit } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import * as controller from './auth.controller.js';

// Built by a function, not at import time, so each app (and each test) gets its own rate-limit counters.
export function createAuthRouter(): Router {
  const router = Router();

  const loginLimit = createRateLimit({
    limit: 20,
    windowMinutes: 15,
    message: 'Too many sign-in attempts from this network. Wait 15 minutes and try again.',
  });
  const resetLimit = createRateLimit({
    limit: 5,
    windowMinutes: 60,
    message: 'Too many password reset requests. Wait an hour and try again.',
  });
  const refreshLimit = createRateLimit({
    limit: 120,
    windowMinutes: 15,
    message: 'Too many requests. Wait a few minutes and try again.',
  });

  // Anyone may call these.
  router.post('/auth/login', loginLimit, validate({ body: loginSchema }), controller.login);
  router.post('/auth/refresh', refreshLimit, controller.refresh);
  router.post('/auth/logout', controller.logout);
  router.post(
    '/auth/forgot-password',
    resetLimit,
    validate({ body: forgotPasswordSchema }),
    controller.forgotPassword,
  );
  router.get(
    '/auth/reset-password/:token',
    refreshLimit,
    validate({ params: controller.resetTokenParamsSchema }),
    controller.checkResetToken,
  );
  router.post(
    '/auth/reset-password',
    resetLimit,
    validate({ body: resetPasswordSchema }),
    controller.resetPassword,
  );

  // Signed in. Someone who must change their password can still reach these.
  const signedIn = requireAuth({ allowPasswordChangePending: true });
  router.get('/auth/me', signedIn, controller.me);
  router.post(
    '/auth/change-password',
    signedIn,
    validate({ body: changePasswordSchema }),
    controller.changePassword,
  );
  router.get('/auth/sessions', signedIn, controller.listSessions);
  router.delete(
    '/auth/sessions/:id',
    signedIn,
    validate({ params: controller.sessionParamsSchema }),
    controller.revokeSession,
  );

  return router;
}
