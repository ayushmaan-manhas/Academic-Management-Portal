import { model, Schema, type HydratedDocument, type Types } from 'mongoose';
import { CLIENT_KINDS, type ClientKind } from '@study-shack/shared';

// One refresh token. Each time a refresh token is used it is replaced by a new one,
// so a single login on one device leaves a chain of these documents. The chain shares
// a `familyId`, and only its newest link is still usable.
export interface Session {
  userId: Types.ObjectId;
  familyId: string;
  // SHA-256 of the refresh token. The token itself is never stored.
  tokenHash: string;
  client: ClientKind;
  userAgent: string;
  ip?: string | null;
  // When this login (the whole family) began.
  signedInAt: Date;
  expiresAt: Date;
  revokedAt?: Date | null;
  // The session that took this one's place when the token was rotated.
  replacedBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const sessionSchema = new Schema<Session>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    familyId: { type: String, required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    client: { type: String, enum: CLIENT_KINDS, required: true },
    userAgent: { type: String, default: '' },
    ip: { type: String, default: null },
    signedInAt: { type: Date, required: true },
    // A TTL index: MongoDB deletes the document by itself once this time has passed.
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
    revokedAt: { type: Date, default: null },
    replacedBy: { type: Schema.Types.ObjectId, ref: 'Session', default: null },
  },
  { timestamps: true },
);

export type SessionDocument = HydratedDocument<Session>;
export const SessionModel = model<Session>('Session', sessionSchema);
