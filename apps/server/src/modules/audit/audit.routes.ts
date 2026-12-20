import { Router, type Request, type Response } from 'express';
import { auditLogQuerySchema, type AuditLogQuery } from '@study-shack/shared';
import { sendList } from '../../lib/api-response.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate, validQuery } from '../../middleware/validate.js';
import { listAuditLogs } from './audit.service.js';

export function createAuditRouter(): Router {
  const router = Router();

  router.get(
    '/admin/audit-logs',
    requireAuth(),
    requireRole('admin'),
    validate({ query: auditLogQuerySchema }),
    async (req: Request, res: Response): Promise<void> => {
      const { items, meta } = await listAuditLogs(validQuery<AuditLogQuery>(req));
      sendList(res, items, meta);
    },
  );

  return router;
}
