import { Router, type Request, type RequestHandler } from 'express';
import {
  adminResetPasswordSchema,
  adminStudentCreateSchema,
  adminStudentListQuerySchema,
  adminStudentUpdateSchema,
  approveRegistrationSchema,
  courseIdParamsSchema,
  enrollmentsInputSchema,
  materialIdParamsSchema,
  materialListQuerySchema,
  myProfileUpdateSchema,
  registrationInputSchema,
  registrationListQuerySchema,
  rejectRegistrationSchema,
  STUDENT_PHOTO_MAX_MB,
  studentFileParamsSchema,
  studentIdParamsSchema,
  usernameAvailableQuerySchema,
  type AdminResetPasswordInput,
  type AdminStudentCreateInput,
  type AdminStudentListQuery,
  type AdminStudentUpdateInput,
  type ApproveRegistrationInput,
  type EnrollmentsInput,
  type MaterialListQuery,
  type MyProfileUpdateInput,
  type RegistrationInput,
  type RegistrationListQuery,
  type RejectRegistrationInput,
} from '@study-shack/shared';
import { sendData, sendList } from '../../lib/api-response.js';
import { sendPrivateImage } from '../../lib/send-private-image.js';
import { currentUser, requireAuth, requireRole } from '../../middleware/auth.js';
import { createRateLimit } from '../../middleware/rate-limit.js';
import { imageUpload, uploadedFiles } from '../../middleware/uploads.js';
import { validate, validBody, validParams, validQuery } from '../../middleware/validate.js';
import { actorOf } from '../branches/branch.routes.js';
import * as portal from './portal.service.js';
import * as registrations from './registration.service.js';
import * as students from './student.service.js';

export function createStudentRouter(): Router {
  const router = Router();
  const admin: RequestHandler[] = [requireAuth(), requireRole('admin')];
  const student: RequestHandler[] = [requireAuth(), requireRole('student')];
  const idOf = (req: Request): string => validParams<{ id: string }>(req).id;
  // The signed-in student, always from the login and never from the address or body.
  const me = (req: Request): string => currentUser(req).id;
  const photoUpload = imageUpload({
    field: 'photo',
    maxFiles: 1,
    maxMegabytes: STUDENT_PHOTO_MAX_MB,
  });

  // ---------- Public: registration ----------

  // This answer does say whether a username exists, which the sign-in page is careful
  // never to do. A register form cannot avoid it, so the limit keeps a program from
  // listing usernames quickly.
  const usernameLimit = createRateLimit({
    limit: 40,
    windowMinutes: 10,
    message: 'Too many checks. Please wait a few minutes and try again.',
  });

  router.get(
    '/registrations/username-available',
    usernameLimit,
    validate({ query: usernameAvailableQuerySchema }),
    async (req, res) => {
      const { username } = validQuery<{ username: string }>(req);
      sendData(res, { available: await registrations.isUsernameAvailable(username) });
    },
  );

  const registerLimit = createRateLimit({
    limit: 5,
    windowMinutes: 60,
    message:
      'Several registrations have come from here already. Please wait an hour, or call the branch.',
  });

  router.post(
    '/registrations',
    registerLimit,
    validate({ body: registrationInputSchema }),
    async (req, res) => {
      await registrations.register(validBody<RegistrationInput>(req));
      sendData(res, { received: true }, 201);
    },
  );

  // ---------- Admin: registrations ----------

  router.get(
    '/admin/registrations',
    ...admin,
    validate({ query: registrationListQuerySchema }),
    async (req, res) => {
      const { items, meta } = await students.listRegistrations(
        validQuery<RegistrationListQuery>(req),
      );
      sendList(res, items, meta);
    },
  );

  router.get('/admin/registrations/count', ...admin, async (_req, res) => {
    sendData(res, await students.countRegistrations());
  });

  router.post(
    '/admin/registrations/:id/approve',
    ...admin,
    validate({ params: studentIdParamsSchema, body: approveRegistrationSchema }),
    async (req, res) => {
      sendData(
        res,
        await registrations.approveRegistration(
          idOf(req),
          validBody<ApproveRegistrationInput>(req),
          actorOf(req),
        ),
      );
    },
  );

  router.post(
    '/admin/registrations/:id/reject',
    ...admin,
    validate({ params: studentIdParamsSchema, body: rejectRegistrationSchema }),
    async (req, res) => {
      sendData(
        res,
        await registrations.rejectRegistration(
          idOf(req),
          validBody<RejectRegistrationInput>(req),
          actorOf(req),
        ),
      );
    },
  );

  // ---------- Admin: students ----------

  router.get(
    '/admin/students',
    ...admin,
    validate({ query: adminStudentListQuerySchema }),
    async (req, res) => {
      const { items, meta } = await students.listStudents(validQuery<AdminStudentListQuery>(req));
      sendList(res, items, meta);
    },
  );

  router.post(
    '/admin/students',
    ...admin,
    validate({ body: adminStudentCreateSchema }),
    async (req, res) => {
      sendData(
        res,
        await students.createStudent(validBody<AdminStudentCreateInput>(req), actorOf(req)),
        201,
      );
    },
  );

  router.get(
    '/admin/students/:id',
    ...admin,
    validate({ params: studentIdParamsSchema }),
    async (req, res) => {
      sendData(res, await students.getStudent(idOf(req)));
    },
  );

  router.patch(
    '/admin/students/:id',
    ...admin,
    validate({ params: studentIdParamsSchema, body: adminStudentUpdateSchema }),
    async (req, res) => {
      sendData(
        res,
        await students.updateStudent(
          idOf(req),
          validBody<AdminStudentUpdateInput>(req),
          actorOf(req),
        ),
      );
    },
  );

  router.put(
    '/admin/students/:id/enrollments',
    ...admin,
    validate({ params: studentIdParamsSchema, body: enrollmentsInputSchema }),
    async (req, res) => {
      sendData(
        res,
        await students.setStudentEnrollments(
          idOf(req),
          validBody<EnrollmentsInput>(req),
          actorOf(req),
        ),
      );
    },
  );

  router.post(
    '/admin/students/:id/reset-password',
    ...admin,
    validate({ params: studentIdParamsSchema, body: adminResetPasswordSchema }),
    async (req, res) => {
      sendData(
        res,
        await students.resetStudentPassword(
          idOf(req),
          validBody<AdminResetPasswordInput>(req),
          actorOf(req),
        ),
      );
    },
  );

  router.post(
    '/admin/students/:id/disable',
    ...admin,
    validate({ params: studentIdParamsSchema }),
    async (req, res) => {
      sendData(res, await students.setStudentDisabled(idOf(req), true, actorOf(req)));
    },
  );

  router.post(
    '/admin/students/:id/enable',
    ...admin,
    validate({ params: studentIdParamsSchema }),
    async (req, res) => {
      sendData(res, await students.setStudentDisabled(idOf(req), false, actorOf(req)));
    },
  );

  router.put(
    '/admin/students/:id/photo',
    ...admin,
    validate({ params: studentIdParamsSchema }),
    photoUpload,
    async (req, res) => {
      sendData(
        res,
        await students.setStudentPhotoAsAdmin(idOf(req), uploadedFiles(req)[0], actorOf(req)),
      );
    },
  );

  router.delete(
    '/admin/students/:id/photo',
    ...admin,
    validate({ params: studentIdParamsSchema }),
    async (req, res) => {
      sendData(res, await students.removeStudentPhotoAsAdmin(idOf(req), actorOf(req)));
    },
  );

  // ---------- The student's own record ----------

  router.get('/me/profile', ...student, async (req, res) => {
    sendData(res, await portal.getMyProfile(me(req)));
  });

  router.patch(
    '/me/profile',
    ...student,
    validate({ body: myProfileUpdateSchema }),
    async (req, res) => {
      sendData(res, await portal.updateMyProfile(me(req), validBody<MyProfileUpdateInput>(req)));
    },
  );

  router.put('/me/photo', ...student, photoUpload, async (req, res) => {
    sendData(res, await portal.setMyPhoto(me(req), uploadedFiles(req)[0]));
  });

  router.delete('/me/photo', ...student, async (req, res) => {
    sendData(res, await portal.removeMyPhoto(me(req)));
  });

  router.get('/me/courses', ...student, async (req, res) => {
    sendData(res, await portal.listMyCourses(me(req)));
  });

  router.get(
    '/me/courses/:id/materials',
    ...student,
    validate({ params: courseIdParamsSchema, query: materialListQuerySchema }),
    async (req, res) => {
      const { items, meta } = await portal.listMyMaterials(
        me(req),
        idOf(req),
        validQuery<MaterialListQuery>(req),
      );
      sendList(res, items, meta);
    },
  );

  router.get(
    '/me/materials/:id',
    ...student,
    validate({ params: materialIdParamsSchema }),
    async (req, res) => {
      sendData(res, await portal.getMyMaterial(me(req), idOf(req)));
    },
  );

  // ---------- Private files ----------

  // A student's photo: for the admin, and for that student.
  router.get(
    '/files/students/:id/photo',
    requireAuth(),
    validate({ params: studentFileParamsSchema }),
    async (req, res) => {
      const user = currentUser(req);
      const filePath = await students.findStudentPhoto(idOf(req), { id: user.id, role: user.role });
      await sendPrivateImage(res, filePath);
    },
  );

  return router;
}
