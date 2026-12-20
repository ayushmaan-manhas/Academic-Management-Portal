import { Router, type Request, type RequestHandler } from 'express';
import {
  adminBranchListQuerySchema,
  appointmentHoursSchema,
  branchIdParamsSchema,
  branchInputSchema,
  branchListQuerySchema,
  branchPhotoParamsSchema,
  branchSlugParamsSchema,
  branchUpdateSchema,
  MAX_BRANCH_PHOTOS,
  nearbyQuerySchema,
  type AdminBranchListQuery,
  type AppointmentHours,
  type BranchInput,
  type BranchListQuery,
  type NearbyQuery,
} from '@study-shack/shared';
import { sendData, sendList } from '../../lib/api-response.js';
import { getRequestInfo } from '../../lib/request-info.js';
import { currentUser, requireAuth, requireRole } from '../../middleware/auth.js';
import { imageUpload, uploadedFiles } from '../../middleware/uploads.js';
import { validate, validBody, validParams, validQuery } from '../../middleware/validate.js';
import * as service from './branch.service.js';

// Who is making the change, for the audit log. Always read from the login, never the request body.
export function actorOf(req: Request): service.Actor {
  return { id: currentUser(req).id, ip: getRequestInfo(req).ip };
}

export function createBranchRouter(): Router {
  const router = Router();

  // ---------- Public ----------

  router.get('/branches', validate({ query: branchListQuerySchema }), async (req, res) => {
    const { items, meta } = await service.listPublicBranches(validQuery<BranchListQuery>(req));
    sendList(res, items, meta);
  });

  // These two fixed paths must come before /branches/:slug, or "cities" would be read as a slug.
  router.get('/branches/cities', async (_req, res) => {
    sendData(res, await service.listBranchCities());
  });

  router.get('/branches/nearby', validate({ query: nearbyQuerySchema }), async (req, res) => {
    sendData(res, await service.findNearbyBranches(validQuery<NearbyQuery>(req)));
  });

  router.get('/branches/:slug', validate({ params: branchSlugParamsSchema }), async (req, res) => {
    sendData(res, await service.getPublicBranch(validParams<{ slug: string }>(req).slug));
  });

  // ---------- Admin ----------

  const admin: RequestHandler[] = [requireAuth(), requireRole('admin')];

  router.get(
    '/admin/branches',
    ...admin,
    validate({ query: adminBranchListQuerySchema }),
    async (req, res) => {
      const { items, meta } = await service.listAdminBranches(
        validQuery<AdminBranchListQuery>(req),
      );
      sendList(res, items, meta);
    },
  );

  router.post(
    '/admin/branches',
    ...admin,
    validate({ body: branchInputSchema }),
    async (req, res) => {
      sendData(res, await service.createBranch(validBody<BranchInput>(req), actorOf(req)), 201);
    },
  );

  router.get(
    '/admin/branches/:id',
    ...admin,
    validate({ params: branchIdParamsSchema }),
    async (req, res) => {
      sendData(res, await service.getAdminBranch(validParams<{ id: string }>(req).id));
    },
  );

  router.patch(
    '/admin/branches/:id',
    ...admin,
    validate({ params: branchIdParamsSchema, body: branchUpdateSchema }),
    async (req, res) => {
      sendData(
        res,
        await service.updateBranch(
          validParams<{ id: string }>(req).id,
          validBody<BranchInput>(req),
          actorOf(req),
        ),
      );
    },
  );

  router.delete(
    '/admin/branches/:id',
    ...admin,
    validate({ params: branchIdParamsSchema }),
    async (req, res) => {
      await service.deleteBranch(validParams<{ id: string }>(req).id, actorOf(req));
      sendData(res, { deleted: true });
    },
  );

  router.post(
    '/admin/branches/:id/photos',
    ...admin,
    validate({ params: branchIdParamsSchema }),
    imageUpload({ field: 'photos', maxFiles: MAX_BRANCH_PHOTOS }),
    async (req, res) => {
      sendData(
        res,
        await service.addBranchPhotos(
          validParams<{ id: string }>(req).id,
          uploadedFiles(req),
          actorOf(req),
        ),
        201,
      );
    },
  );

  router.delete(
    '/admin/branches/:id/photos/:key',
    ...admin,
    validate({ params: branchPhotoParamsSchema }),
    async (req, res) => {
      const { id, key } = validParams<{ id: string; key: string }>(req);
      sendData(res, await service.removeBranchPhoto(id, key, actorOf(req)));
    },
  );

  router.put(
    '/admin/branches/:id/appointment-hours',
    ...admin,
    validate({ params: branchIdParamsSchema, body: appointmentHoursSchema }),
    async (req, res) => {
      sendData(
        res,
        await service.setAppointmentHours(
          validParams<{ id: string }>(req).id,
          validBody<AppointmentHours>(req),
          actorOf(req),
        ),
      );
    },
  );

  return router;
}
