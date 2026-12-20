import { z } from 'zod';
import { paginationQuerySchema } from './pagination.js';

// GET /admin/audit-logs
export const auditLogQuerySchema = paginationQuerySchema.extend({
  actor: z
    .string()
    .regex(/^[a-f0-9]{24}$/)
    .optional(),
  action: z.string().trim().max(60).optional(),
  // Calendar dates in IST, as YYYY-MM-DD.
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});
export type AuditLogQuery = z.infer<typeof auditLogQuerySchema>;

export const auditLogEntrySchema = z.object({
  id: z.string(),
  actorId: z.string().nullable(),
  actorName: z.string().nullable(),
  action: z.string(),
  entity: z.string(),
  entityId: z.string().nullable(),
  summary: z.string(),
  at: z.string(),
});
export type AuditLogEntry = z.infer<typeof auditLogEntrySchema>;
