import { Router, type RequestHandler } from 'express';
import {
  academySettingsInputSchema,
  coursesExploreQuerySchema,
  geocodeQuerySchema,
  type AcademySettingsInput,
  type CoursesExploreQuery,
} from '@study-shack/shared';
import { sendData } from '../../lib/api-response.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { createRateLimit } from '../../middleware/rate-limit.js';
import { validate, validBody, validQuery } from '../../middleware/validate.js';
import { actorOf } from '../branches/branch.routes.js';
import { exploreCourses } from '../courses/course.service.js';
import type { Geocoder } from '../geocode/geocode.service.js';
import { getAcademySettings, updateAcademySettings } from '../settings/settings.service.js';
import { getPublicStats } from './public.service.js';

// Small read-only routes for the public pages, plus the academy settings they show.
export function createPublicRouter(geocoder: Geocoder): Router {
  const router = Router();

  router.get('/public/stats', async (_req, res) => {
    sendData(res, await getPublicStats());
  });

  // The academy's name and contact details, for the footer and the Contact us page.
  router.get('/public/academy', async (_req, res) => {
    sendData(res, await getAcademySettings());
  });

  router.get(
    '/courses/explore',
    validate({ query: coursesExploreQuerySchema }),
    async (req, res) => {
      sendData(res, await exploreCourses(validQuery<CoursesExploreQuery>(req)));
    },
  );

  const geocodeLimit = createRateLimit({
    limit: 20,
    windowMinutes: 10,
    message: 'Too many place searches from this network. Wait a few minutes and try again.',
  });

  router.get(
    '/geocode',
    geocodeLimit,
    validate({ query: geocodeQuerySchema }),
    async (req, res) => {
      sendData(res, await geocoder.search(validQuery<{ q: string }>(req).q));
    },
  );

  // ---------- Admin ----------

  const admin: RequestHandler[] = [requireAuth(), requireRole('admin')];

  router.get('/admin/settings', ...admin, async (_req, res) => {
    sendData(res, await getAcademySettings());
  });

  router.put(
    '/admin/settings',
    ...admin,
    validate({ body: academySettingsInputSchema }),
    async (req, res) => {
      sendData(
        res,
        await updateAcademySettings(validBody<AcademySettingsInput>(req), actorOf(req)),
      );
    },
  );

  return router;
}
