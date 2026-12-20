import type { ClientSession, QueryFilter } from 'mongoose';
import type { AuditLogEntry, AuditLogQuery } from '@study-shack/shared';
import type { PageMeta } from '../../lib/api-response.js';
import { istMoment } from '../../lib/dates.js';
import { UserModel } from '../users/user.model.js';
import { AuditLogModel, type AuditLog } from './audit-log.model.js';

interface AuditInput {
  actorId: string | null;
  action: string;
  entity: string;
  entityId?: string | null;
  summary: string;
  meta?: Record<string, unknown>;
  ip?: string | null;
}

// Every admin action that changes data calls this. Pass the transaction's `session`
// so the entry is written only if the change itself is saved.
export async function recordAudit(input: AuditInput, session?: ClientSession): Promise<void> {
  await AuditLogModel.create(
    [
      {
        actorId: input.actorId,
        action: input.action,
        entity: input.entity,
        entityId: input.entityId ?? null,
        summary: input.summary,
        ...(input.meta ? { meta: input.meta } : {}),
        ip: input.ip ?? null,
        at: new Date(),
      },
    ],
    session ? { session } : {},
  );
}

export async function listAuditLogs(
  query: AuditLogQuery,
): Promise<{ items: AuditLogEntry[]; meta: PageMeta }> {
  const filter: QueryFilter<AuditLog> = {};
  if (query.actor) filter.actorId = query.actor;
  if (query.action) filter.action = query.action;
  if (query.from || query.to) {
    filter.at = {
      ...(query.from ? { $gte: istMoment(query.from) } : {}),
      // `to` is inclusive, so stop just before the start of the next day.
      ...(query.to ? { $lt: new Date(istMoment(query.to).getTime() + 24 * 60 * 60 * 1000) } : {}),
    };
  }

  const [logs, total] = await Promise.all([
    AuditLogModel.find(filter)
      .sort({ at: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    AuditLogModel.countDocuments(filter),
  ]);

  const actorIds = [...new Set(logs.flatMap((log) => (log.actorId ? [String(log.actorId)] : [])))];
  const actors = await UserModel.find({ _id: { $in: actorIds } }, { name: 1 }).lean();
  const nameById = new Map(actors.map((actor) => [String(actor._id), actor.name]));

  return {
    items: logs.map((log) => ({
      id: String(log._id),
      actorId: log.actorId ? String(log.actorId) : null,
      actorName: log.actorId ? (nameById.get(String(log.actorId)) ?? null) : null,
      action: log.action,
      entity: log.entity,
      entityId: log.entityId ?? null,
      summary: log.summary,
      at: log.at.toISOString(),
    })),
    meta: { page: query.page, limit: query.limit, total },
  };
}
