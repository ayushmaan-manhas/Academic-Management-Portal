import { Router, type RequestHandler } from 'express';
import {
  adminAppointmentListQuerySchema,
  adminCancelSchema,
  appointmentBookingSchema,
  appointmentCalendarQuerySchema,
  appointmentIdParamsSchema,
  appointmentNoteSchema,
  manageTokenParamsSchema,
  slotsQuerySchema,
  visitorCancelSchema,
  type AdminAppointmentListQuery,
  type AdminCancelInput,
  type AppointmentBookingInput,
  type AppointmentCalendarQuery,
  type AppointmentNoteInput,
  type SlotsQuery,
  type VisitorCancelInput,
} from '@study-shack/shared';
import { sendData, sendList } from '../../lib/api-response.js';
import { getRequestInfo } from '../../lib/request-info.js';
import { currentUser, requireAuth, requireRole } from '../../middleware/auth.js';
import { createRateLimit } from '../../middleware/rate-limit.js';
import { validate, validBody, validParams, validQuery } from '../../middleware/validate.js';
import { actorOf } from '../branches/branch.routes.js';
import * as service from './appointment.service.js';

export function createAppointmentRouter(): Router {
  const router = Router();
  const idOf = (req: Parameters<RequestHandler>[0]): string => validParams<{ id: string }>(req).id;

  // ---------- Public ----------

  router.get(
    '/branches/:id/slots',
    validate({ params: appointmentIdParamsSchema, query: slotsQuerySchema }),
    async (req, res) => {
      sendData(res, await service.getBranchSlots(idOf(req), validQuery<SlotsQuery>(req)));
    },
  );

  const bookingLimit = createRateLimit({
    limit: 8,
    windowMinutes: 60,
    message: 'You have made several bookings already. Please wait an hour, or call the branch.',
  });

  router.post(
    '/appointments',
    bookingLimit,
    validate({ body: appointmentBookingSchema }),
    async (req, res) => {
      const booked = await service.bookAppointment(
        validBody<AppointmentBookingInput>(req),
        getRequestInfo(req),
      );
      // A bot that filled the hidden field gets the same kind of answer as a person.
      sendData(res, booked ?? { received: true }, 201);
    },
  );

  // The manage link's secret is 256 random bits, so it cannot be guessed. The limit
  // only stops a program hammering the endpoint.
  const manageLimit = createRateLimit({
    limit: 60,
    windowMinutes: 10,
    message: 'Too many requests. Please wait a few minutes and try again.',
  });

  router.get(
    '/appointments/manage/:token',
    manageLimit,
    validate({ params: manageTokenParamsSchema }),
    async (req, res) => {
      sendData(res, await service.getAppointmentByToken(validParams<{ token: string }>(req).token));
    },
  );

  router.post(
    '/appointments/manage/:token/cancel',
    manageLimit,
    validate({ params: manageTokenParamsSchema, body: visitorCancelSchema }),
    async (req, res) => {
      sendData(
        res,
        await service.cancelAppointmentByToken(
          validParams<{ token: string }>(req).token,
          validBody<VisitorCancelInput>(req),
        ),
      );
    },
  );

  // ---------- A signed-in student ----------
  // Whose bookings these are always comes from the login, never from the request.

  const student: RequestHandler[] = [requireAuth(), requireRole('student')];

  router.get('/me/appointments', ...student, async (req, res) => {
    sendData(res, await service.listMyAppointments(currentUser(req).id));
  });

  router.post(
    '/me/appointments',
    ...student,
    validate({ body: appointmentBookingSchema }),
    async (req, res) => {
      const booked = await service.bookAppointment(
        validBody<AppointmentBookingInput>(req),
        getRequestInfo(req),
        { studentUserId: currentUser(req).id },
      );
      sendData(res, booked ?? { received: true }, 201);
    },
  );

  router.post(
    '/me/appointments/:id/cancel',
    ...student,
    validate({ params: appointmentIdParamsSchema, body: visitorCancelSchema }),
    async (req, res) => {
      sendData(
        res,
        await service.cancelMyAppointment(
          currentUser(req).id,
          idOf(req),
          validBody<VisitorCancelInput>(req),
        ),
      );
    },
  );

  // ---------- Admin ----------

  const admin: RequestHandler[] = [requireAuth(), requireRole('admin')];

  router.get(
    '/admin/appointments',
    ...admin,
    validate({ query: adminAppointmentListQuerySchema }),
    async (req, res) => {
      const { items, meta } = await service.listAdminAppointments(
        validQuery<AdminAppointmentListQuery>(req),
      );
      sendList(res, items, meta);
    },
  );

  router.get(
    '/admin/appointments/calendar',
    ...admin,
    validate({ query: appointmentCalendarQuerySchema }),
    async (req, res) => {
      sendData(
        res,
        await service.getAppointmentCalendar(validQuery<AppointmentCalendarQuery>(req)),
      );
    },
  );

  router.patch(
    '/admin/appointments/:id',
    ...admin,
    validate({ params: appointmentIdParamsSchema, body: appointmentNoteSchema }),
    async (req, res) => {
      sendData(
        res,
        await service.updateAppointmentNote(
          idOf(req),
          validBody<AppointmentNoteInput>(req),
          actorOf(req),
        ),
      );
    },
  );

  router.post(
    '/admin/appointments/:id/confirm',
    ...admin,
    validate({ params: appointmentIdParamsSchema }),
    async (req, res) => {
      sendData(res, await service.confirmAppointment(idOf(req), actorOf(req)));
    },
  );

  router.post(
    '/admin/appointments/:id/cancel',
    ...admin,
    validate({ params: appointmentIdParamsSchema, body: adminCancelSchema }),
    async (req, res) => {
      sendData(
        res,
        await service.cancelAppointmentAsAdmin(
          idOf(req),
          validBody<AdminCancelInput>(req),
          actorOf(req),
        ),
      );
    },
  );

  router.post(
    '/admin/appointments/:id/complete',
    ...admin,
    validate({ params: appointmentIdParamsSchema }),
    async (req, res) => {
      sendData(res, await service.completeAppointment(idOf(req), actorOf(req)));
    },
  );

  router.post(
    '/admin/appointments/:id/no-show',
    ...admin,
    validate({ params: appointmentIdParamsSchema }),
    async (req, res) => {
      sendData(res, await service.markAppointmentNoShow(idOf(req), actorOf(req)));
    },
  );

  return router;
}
