import { model, Schema, type Types } from 'mongoose';

// A record of who changed what, and when. Entries are only ever added, never edited or deleted.
export interface AuditLog {
  // Null for things the system did by itself, such as the seed script.
  actorId?: Types.ObjectId | null;
  // What happened, as `entity.verb`: 'auth.password_changed', 'student.approved'.
  action: string;
  entity: string;
  entityId?: string | null;
  // One plain sentence for the admin's activity feed.
  summary: string;
  // Extra details. Never put passwords or tokens in here.
  meta?: Record<string, unknown>;
  ip?: string | null;
  at: Date;
}

const auditLogSchema = new Schema<AuditLog>({
  actorId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  action: { type: String, required: true },
  entity: { type: String, required: true },
  entityId: { type: String, default: null },
  summary: { type: String, required: true },
  meta: { type: Schema.Types.Mixed, default: undefined },
  ip: { type: String, default: null },
  at: { type: Date, required: true, default: () => new Date() },
});

auditLogSchema.index({ at: -1 });
auditLogSchema.index({ actorId: 1, at: -1 });
auditLogSchema.index({ action: 1, at: -1 });

export const AuditLogModel = model<AuditLog>('AuditLog', auditLogSchema);
