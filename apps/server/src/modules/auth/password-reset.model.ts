import { model, Schema, type Types } from 'mongoose';

// A "forgot password" link. It works once, for 30 minutes.
export interface PasswordReset {
  userId: Types.ObjectId;
  // SHA-256 of the token in the emailed link.
  tokenHash: string;
  expiresAt: Date;
  usedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const passwordResetSchema = new Schema<PasswordReset>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    tokenHash: { type: String, required: true, unique: true },
    // TTL index: MongoDB removes old links by itself.
    expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
    usedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export const PasswordResetModel = model<PasswordReset>('PasswordReset', passwordResetSchema);
