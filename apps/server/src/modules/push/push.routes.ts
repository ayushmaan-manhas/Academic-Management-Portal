import { Router } from 'express';
import {
  pushSubscriptionInputSchema,
  pushUnsubscribeSchema,
  type PushSubscriptionInput,
  type PushUnsubscribeInput,
} from '@study-shack/shared';
import { sendData } from '../../lib/api-response.js';
import { getRequestInfo } from '../../lib/request-info.js';
import { currentUser, requireAuth } from '../../middleware/auth.js';
import { validate, validBody } from '../../middleware/validate.js';
import * as push from './push.service.js';

// Push notifications for the signed-in person's own devices, whatever their role.
export function createPushRouter(): Router {
  const router = Router();

  // The key a browser needs before it can subscribe; null when push is off.
  router.get('/push/key', requireAuth(), (_req, res) => {
    sendData(res, push.pushConfig());
  });

  // "Send notifications to this browser." The owner is the token's user, never the body's.
  router.put(
    '/push/subscription',
    requireAuth(),
    validate({ body: pushSubscriptionInputSchema }),
    async (req, res) => {
      const user = currentUser(req);
      sendData(
        res,
        await push.saveSubscription(
          { id: user.id, familyId: user.familyId },
          validBody<PushSubscriptionInput>(req),
          getRequestInfo(req).userAgent,
        ),
      );
    },
  );

  router.delete(
    '/push/subscription',
    requireAuth(),
    validate({ body: pushUnsubscribeSchema }),
    async (req, res) => {
      sendData(
        res,
        await push.removeSubscription(
          currentUser(req).id,
          validBody<PushUnsubscribeInput>(req).endpoint,
        ),
      );
    },
  );

  return router;
}
