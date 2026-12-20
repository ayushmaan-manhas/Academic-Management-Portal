import { Router } from 'express';
import { sendData } from '../../lib/api-response.js';
import { currentUser, requireAuth, requireRole } from '../../middleware/auth.js';
import * as dashboard from './dashboard.service.js';

export function createDashboardRouter(): Router {
  const router = Router();

  router.get('/admin/dashboard', requireAuth(), requireRole('admin'), async (_req, res) => {
    sendData(res, await dashboard.adminDashboard());
  });

  // The student comes from the login: there is nothing in the address to change.
  router.get('/me/dashboard', requireAuth(), requireRole('student'), async (req, res) => {
    sendData(res, await dashboard.studentDashboard(currentUser(req).id));
  });

  return router;
}
