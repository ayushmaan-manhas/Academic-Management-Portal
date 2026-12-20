import { z } from 'zod';

// Shape of GET /api/v1/health (inside the `data` field of the success envelope).
export const healthReportSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  database: z.object({
    connected: z.boolean(),
    replicaSet: z.boolean(),
    replicaSetName: z.string().nullable(),
  }),
});

export type HealthReport = z.infer<typeof healthReportSchema>;
