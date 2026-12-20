import { Router, type Request, type RequestHandler } from 'express';
import {
  attendanceOverviewQuerySchema,
  attendanceReportFiltersSchema,
  attendanceReportQuerySchema,
  attendanceRosterQuerySchema,
  attendanceSaveSchema,
  attendanceSettingsSchema,
  studentIdParamsSchema,
  type AttendanceOverviewQuery,
  type AttendanceReportFilters,
  type AttendanceReportQuery,
  type AttendanceRosterQuery,
  type AttendanceSaveInput,
  type AttendanceSettings,
} from '@study-shack/shared';
import { sendData, sendList } from '../../lib/api-response.js';
import { sendCsv } from '../../lib/send-csv.js';
import { currentUser, requireAuth, requireRole } from '../../middleware/auth.js';
import { validate, validBody, validParams, validQuery } from '../../middleware/validate.js';
import { actorOf } from '../branches/branch.routes.js';
import * as settings from '../settings/attendance-settings.service.js';
import * as attendance from './attendance.service.js';

export function createAttendanceRouter(): Router {
  const router = Router();
  const admin: RequestHandler[] = [requireAuth(), requireRole('admin')];
  const student: RequestHandler[] = [requireAuth(), requireRole('student')];
  // The signed-in student, always from the login and never from the address or body.
  const me = (req: Request): string => currentUser(req).id;

  // ---------- Admin: settings ----------

  router.get('/admin/settings/attendance', ...admin, async (_req, res) => {
    sendData(res, await settings.getAttendanceSettings());
  });

  router.put(
    '/admin/settings/attendance',
    ...admin,
    validate({ body: attendanceSettingsSchema }),
    async (req, res) => {
      sendData(
        res,
        await settings.updateAttendanceSettings(validBody<AttendanceSettings>(req), actorOf(req)),
      );
    },
  );

  // ---------- Admin: marking a day ----------

  router.get(
    '/admin/attendance/roster',
    ...admin,
    validate({ query: attendanceRosterQuerySchema }),
    async (req, res) => {
      sendData(res, await attendance.getRoster(validQuery<AttendanceRosterQuery>(req)));
    },
  );

  router.put(
    '/admin/attendance',
    ...admin,
    validate({ body: attendanceSaveSchema }),
    async (req, res) => {
      sendData(
        res,
        await attendance.saveAttendance(validBody<AttendanceSaveInput>(req), actorOf(req)),
      );
    },
  );

  router.delete(
    '/admin/attendance',
    ...admin,
    validate({ query: attendanceRosterQuerySchema }),
    async (req, res) => {
      sendData(
        res,
        await attendance.clearAttendance(validQuery<AttendanceRosterQuery>(req), actorOf(req)),
      );
    },
  );

  // ---------- Admin: reports ----------

  router.get(
    '/admin/attendance/report',
    ...admin,
    validate({ query: attendanceReportQuerySchema }),
    async (req, res) => {
      const { items, meta } = await attendance.attendanceReport(
        validQuery<AttendanceReportQuery>(req),
      );
      sendList(res, items, meta);
    },
  );

  router.get(
    '/admin/attendance/report.csv',
    ...admin,
    validate({ query: attendanceReportFiltersSchema }),
    async (req, res) => {
      sendCsv(res, await attendance.attendanceReportCsv(validQuery<AttendanceReportFilters>(req)));
    },
  );

  router.get(
    '/admin/attendance/summary',
    ...admin,
    validate({ query: attendanceReportFiltersSchema }),
    async (req, res) => {
      sendData(res, await attendance.attendanceSummary(validQuery<AttendanceReportFilters>(req)));
    },
  );

  router.get(
    '/admin/students/:id/attendance',
    ...admin,
    validate({ params: studentIdParamsSchema, query: attendanceOverviewQuerySchema }),
    async (req, res) => {
      sendData(
        res,
        await attendance.studentAttendance(
          validParams<{ id: string }>(req).id,
          validQuery<AttendanceOverviewQuery>(req),
        ),
      );
    },
  );

  // ---------- The student's own attendance ----------

  router.get(
    '/me/attendance',
    ...student,
    validate({ query: attendanceOverviewQuerySchema }),
    async (req, res) => {
      sendData(
        res,
        await attendance.myAttendance(me(req), validQuery<AttendanceOverviewQuery>(req)),
      );
    },
  );

  return router;
}
