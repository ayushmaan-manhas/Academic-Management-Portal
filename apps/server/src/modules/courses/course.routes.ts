import { Router, type RequestHandler } from 'express';
import {
  adminCourseListQuerySchema,
  courseIdParamsSchema,
  courseInputSchema,
  MATERIAL_IMAGE_MAX_MB,
  materialFileParamsSchema,
  materialIdParamsSchema,
  materialImageParamsSchema,
  materialInputSchema,
  materialListQuerySchema,
  MAX_MATERIAL_IMAGES,
  type AdminCourseListQuery,
  type CourseInput,
  type MaterialInput,
  type MaterialListQuery,
} from '@study-shack/shared';
import { sendData, sendList } from '../../lib/api-response.js';
import { sendPrivateImage } from '../../lib/send-private-image.js';
import { currentUser, requireAuth, requireRole } from '../../middleware/auth.js';
import { imageUpload, uploadedFiles } from '../../middleware/uploads.js';
import { validate, validBody, validParams, validQuery } from '../../middleware/validate.js';
import { actorOf } from '../branches/branch.routes.js';
import * as courses from './course.service.js';
import * as materials from './material.service.js';

export function createCourseRouter(): Router {
  const router = Router();
  const admin: RequestHandler[] = [requireAuth(), requireRole('admin')];
  const idOf = (req: Parameters<RequestHandler>[0]): string => validParams<{ id: string }>(req).id;

  // ---------- Courses ----------

  router.get(
    '/admin/courses',
    ...admin,
    validate({ query: adminCourseListQuerySchema }),
    async (req, res) => {
      const { items, meta } = await courses.listAdminCourses(validQuery<AdminCourseListQuery>(req));
      sendList(res, items, meta);
    },
  );

  router.post(
    '/admin/courses',
    ...admin,
    validate({ body: courseInputSchema }),
    async (req, res) => {
      sendData(res, await courses.createCourse(validBody<CourseInput>(req), actorOf(req)), 201);
    },
  );

  router.get(
    '/admin/courses/:id',
    ...admin,
    validate({ params: courseIdParamsSchema }),
    async (req, res) => {
      sendData(res, await courses.getAdminCourse(idOf(req)));
    },
  );

  router.patch(
    '/admin/courses/:id',
    ...admin,
    validate({ params: courseIdParamsSchema, body: courseInputSchema }),
    async (req, res) => {
      sendData(
        res,
        await courses.updateCourse(idOf(req), validBody<CourseInput>(req), actorOf(req)),
      );
    },
  );

  router.post(
    '/admin/courses/:id/archive',
    ...admin,
    validate({ params: courseIdParamsSchema }),
    async (req, res) => {
      sendData(res, await courses.archiveCourse(idOf(req), actorOf(req)));
    },
  );

  router.post(
    '/admin/courses/:id/restore',
    ...admin,
    validate({ params: courseIdParamsSchema }),
    async (req, res) => {
      sendData(res, await courses.restoreCourse(idOf(req), actorOf(req)));
    },
  );

  router.delete(
    '/admin/courses/:id',
    ...admin,
    validate({ params: courseIdParamsSchema }),
    async (req, res) => {
      await courses.deleteCourse(idOf(req), actorOf(req));
      sendData(res, { deleted: true });
    },
  );

  // ---------- Study material ----------

  router.get(
    '/admin/courses/:id/materials',
    ...admin,
    validate({ params: courseIdParamsSchema, query: materialListQuerySchema }),
    async (req, res) => {
      const { items, meta } = await materials.listMaterials(
        idOf(req),
        validQuery<MaterialListQuery>(req),
      );
      sendList(res, items, meta);
    },
  );

  router.post(
    '/admin/courses/:id/materials',
    ...admin,
    validate({ params: courseIdParamsSchema, body: materialInputSchema }),
    async (req, res) => {
      sendData(
        res,
        await materials.createMaterial(idOf(req), validBody<MaterialInput>(req), actorOf(req)),
        201,
      );
    },
  );

  router.patch(
    '/admin/materials/:id',
    ...admin,
    validate({ params: materialIdParamsSchema, body: materialInputSchema }),
    async (req, res) => {
      sendData(
        res,
        await materials.updateMaterial(idOf(req), validBody<MaterialInput>(req), actorOf(req)),
      );
    },
  );

  router.delete(
    '/admin/materials/:id',
    ...admin,
    validate({ params: materialIdParamsSchema }),
    async (req, res) => {
      await materials.deleteMaterial(idOf(req), actorOf(req));
      sendData(res, { deleted: true });
    },
  );

  router.post(
    '/admin/materials/:id/images',
    ...admin,
    validate({ params: materialIdParamsSchema }),
    imageUpload({
      field: 'images',
      maxFiles: MAX_MATERIAL_IMAGES,
      maxMegabytes: MATERIAL_IMAGE_MAX_MB,
    }),
    async (req, res) => {
      sendData(
        res,
        await materials.addMaterialImages(idOf(req), uploadedFiles(req), actorOf(req)),
        201,
      );
    },
  );

  router.delete(
    '/admin/materials/:id/images/:key',
    ...admin,
    validate({ params: materialImageParamsSchema }),
    async (req, res) => {
      const { id, key } = validParams<{ id: string; key: string }>(req);
      sendData(res, await materials.removeMaterialImage(id, key, actorOf(req)));
    },
  );

  // ---------- Private files ----------

  // A study material photo. There is no folder a browser can read these from: this
  // route is the only way to one, and it checks the login on every request.
  router.get(
    '/files/materials/:materialId/:key',
    requireAuth(),
    validate({ params: materialFileParamsSchema }),
    async (req, res) => {
      const { materialId, key } = validParams<{ materialId: string; key: string }>(req);
      const user = currentUser(req);
      const filePath = await materials.findMaterialImage(materialId, key, {
        id: user.id,
        role: user.role,
      });
      await sendPrivateImage(res, filePath);
    },
  );

  return router;
}
