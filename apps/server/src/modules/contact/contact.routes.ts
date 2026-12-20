import { Router, type RequestHandler } from 'express';
import {
  contactFormSchema,
  contactIdParamsSchema,
  contactListQuerySchema,
  contactReplySchema,
  contactUpdateSchema,
  type ContactFormInput,
  type ContactListQuery,
  type ContactReplyInput,
  type ContactUpdateInput,
} from '@study-shack/shared';
import { sendData, sendList } from '../../lib/api-response.js';
import { getRequestInfo } from '../../lib/request-info.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { createRateLimit } from '../../middleware/rate-limit.js';
import { validate, validBody, validParams, validQuery } from '../../middleware/validate.js';
import { actorOf } from '../branches/branch.routes.js';
import * as service from './contact.service.js';

export function createContactRouter(): Router {
  const router = Router();

  const contactLimit = createRateLimit({
    limit: 5,
    windowMinutes: 60,
    message: 'You have sent several messages already. Please wait an hour, or call your branch.',
  });

  router.post('/contact', contactLimit, validate({ body: contactFormSchema }), async (req, res) => {
    await service.submitContactMessage(validBody<ContactFormInput>(req), getRequestInfo(req));
    sendData(res, { received: true }, 201);
  });

  const admin: RequestHandler[] = [requireAuth(), requireRole('admin')];

  router.get(
    '/admin/contact-messages',
    ...admin,
    validate({ query: contactListQuerySchema }),
    async (req, res) => {
      const { items, meta } = await service.listContactMessages(validQuery<ContactListQuery>(req));
      sendList(res, items, meta);
    },
  );

  router.patch(
    '/admin/contact-messages/:id',
    ...admin,
    validate({ params: contactIdParamsSchema, body: contactUpdateSchema }),
    async (req, res) => {
      sendData(
        res,
        await service.updateContactMessage(
          validParams<{ id: string }>(req).id,
          validBody<ContactUpdateInput>(req),
          actorOf(req),
        ),
      );
    },
  );

  router.post(
    '/admin/contact-messages/:id/reply',
    ...admin,
    validate({ params: contactIdParamsSchema, body: contactReplySchema }),
    async (req, res) => {
      sendData(
        res,
        await service.replyToContactMessage(
          validParams<{ id: string }>(req).id,
          validBody<ContactReplyInput>(req),
          actorOf(req),
        ),
      );
    },
  );

  return router;
}
