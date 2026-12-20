import { Router, type Request, type RequestHandler } from 'express';
import {
  audiencePreviewInputSchema,
  inboxItemParamsSchema,
  inboxListQuerySchema,
  MAX_NOTIFICATION_IMAGES,
  NOTIFICATION_IMAGE_MAX_MB,
  notificationFileParamsSchema,
  notificationIdParamsSchema,
  notificationInputSchema,
  recipientListQuerySchema,
  sentListQuerySchema,
  type Audience,
  type InboxListQuery,
  type NotificationInput,
  type RecipientListQuery,
  type SentListQuery,
} from '@study-shack/shared';
import { sendData, sendList } from '../../lib/api-response.js';
import { sendPrivateImage } from '../../lib/send-private-image.js';
import { currentUser, requireAuth, requireRole } from '../../middleware/auth.js';
import { imageUpload, payloadField, uploadedFiles } from '../../middleware/uploads.js';
import { validate, validBody, validParams, validQuery } from '../../middleware/validate.js';
import { actorOf } from '../branches/branch.routes.js';
import * as notifications from './notification.service.js';

export function createNotificationRouter(): Router {
  const router = Router();
  const admin: RequestHandler[] = [requireAuth(), requireRole('admin')];
  const idOf = (req: Request): string => validParams<{ id: string }>(req).id;
  // The signed-in person, always from the login and never from the address or body.
  const me = (req: Request): string => currentUser(req).id;

  // ---------- Admin: sending ----------

  // How many students a choice of audience holds, shown while the teacher composes.
  router.post(
    '/admin/notifications/preview',
    ...admin,
    validate({ body: audiencePreviewInputSchema }),
    async (req, res) => {
      const { audience } = validBody<{ audience: Audience }>(req);
      sendData(res, await notifications.previewAudience(audience));
    },
  );

  router.post(
    '/admin/notifications',
    ...admin,
    imageUpload({
      field: 'images',
      maxFiles: MAX_NOTIFICATION_IMAGES,
      maxMegabytes: NOTIFICATION_IMAGE_MAX_MB,
    }),
    payloadField,
    validate({ body: notificationInputSchema }),
    async (req, res) => {
      sendData(
        res,
        await notifications.sendNotification(
          validBody<NotificationInput>(req),
          uploadedFiles(req),
          actorOf(req),
        ),
        201,
      );
    },
  );

  // ---------- Admin: sent history ----------

  router.get(
    '/admin/notifications',
    ...admin,
    validate({ query: sentListQuerySchema }),
    async (req, res) => {
      const { items, meta } = await notifications.listSent(validQuery<SentListQuery>(req));
      sendList(res, items, meta);
    },
  );

  router.get(
    '/admin/notifications/:id',
    ...admin,
    validate({ params: notificationIdParamsSchema }),
    async (req, res) => {
      sendData(res, await notifications.getSent(idOf(req)));
    },
  );

  router.get(
    '/admin/notifications/:id/recipients',
    ...admin,
    validate({ params: notificationIdParamsSchema, query: recipientListQuerySchema }),
    async (req, res) => {
      const { items, meta } = await notifications.listRecipients(
        idOf(req),
        validQuery<RecipientListQuery>(req),
      );
      sendList(res, items, meta);
    },
  );

  // ---------- The signed-in person's inbox (both roles) ----------

  router.get(
    '/me/notifications',
    requireAuth(),
    validate({ query: inboxListQuerySchema }),
    async (req, res) => {
      const { items, meta } = await notifications.listInbox(
        me(req),
        validQuery<InboxListQuery>(req),
      );
      sendList(res, items, meta);
    },
  );

  router.get('/me/notifications/unread-count', requireAuth(), async (req, res) => {
    sendData(res, { unread: await notifications.unreadCountOf(me(req)) });
  });

  // Registered before "/:id/read" so "read-all" is never taken for an id.
  router.post('/me/notifications/read-all', requireAuth(), async (req, res) => {
    sendData(res, await notifications.markAllRead(me(req)));
  });

  router.post(
    '/me/notifications/:id/read',
    requireAuth(),
    validate({ params: inboxItemParamsSchema }),
    async (req, res) => {
      sendData(res, await notifications.markRead(me(req), idOf(req)));
    },
  );

  // ---------- Private files ----------

  // A photo sent with a message: for an admin, or someone the message went to.
  router.get(
    '/files/notifications/:notificationId/:key',
    requireAuth(),
    validate({ params: notificationFileParamsSchema }),
    async (req, res) => {
      const { notificationId, key } = validParams<{ notificationId: string; key: string }>(req);
      const user = currentUser(req);
      const filePath = await notifications.findNotificationImage(notificationId, key, {
        id: user.id,
        role: user.role,
      });
      await sendPrivateImage(res, filePath);
    },
  );

  return router;
}
