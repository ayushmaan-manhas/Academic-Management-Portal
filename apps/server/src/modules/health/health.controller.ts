import type { Request, Response } from 'express';
import { sendData } from '../../lib/api-response.js';
import { getHealthReport } from './health.service.js';

export async function getHealth(_req: Request, res: Response): Promise<void> {
  const report = await getHealthReport();
  // 200 when the database is a replica set, 503 otherwise, so load balancers and uptime checks notice.
  sendData(res, report, report.status === 'ok' ? 200 : 503);
}
