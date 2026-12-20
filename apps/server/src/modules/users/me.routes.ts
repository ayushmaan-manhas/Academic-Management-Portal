import { Router, type Request, type Response } from 'express';
import { updatePreferencesSchema, type UpdatePreferencesInput } from '@study-shack/shared';
import { sendData } from '../../lib/api-response.js';
import { currentUser, requireAuth } from '../../middleware/auth.js';
import { validate, validBody } from '../../middleware/validate.js';
import { updatePreferences } from './user.service.js';

// Routes about the signed-in user's own account, for both roles.
// Later phases add the inbox and the student's own pages under /me.
export function createMeRouter(): Router {
  const router = Router();

  router.patch(
    '/me/preferences',
    requireAuth({ allowPasswordChangePending: true }),
    validate({ body: updatePreferencesSchema }),
    async (req: Request, res: Response): Promise<void> => {
      const user = await updatePreferences(
        currentUser(req).id,
        validBody<UpdatePreferencesInput>(req),
      );
      sendData(res, user);
    },
  );

  return router;
}
