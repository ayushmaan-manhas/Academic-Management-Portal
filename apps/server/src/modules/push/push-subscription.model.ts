import { model, Schema, type HydratedDocument, type Types } from 'mongoose';

// One browser (or installed app) that asked for push notifications. A browser belongs
// to one person at a time: the address is unique, and signing in as someone else on the
// same browser moves it to them.
export interface PushSubscription {
  userId: Types.ObjectId;
  // The login (session family) that turned notifications on. A push goes out only while
  // that login is alive, so a device that was signed out hears nothing more.
  familyId: string;
  // The address the browser's push service gave it.
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent: string;
  lastSeenAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const pushSubscriptionSchema = new Schema<PushSubscription>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    familyId: { type: String, required: true, index: true },
    endpoint: { type: String, required: true, unique: true },
    keys: {
      p256dh: { type: String, required: true },
      auth: { type: String, required: true },
    },
    userAgent: { type: String, default: '' },
    lastSeenAt: { type: Date, required: true },
  },
  { timestamps: true },
);

export type PushSubscriptionDocument = HydratedDocument<PushSubscription>;
export const PushSubscriptionModel = model<PushSubscription>(
  'PushSubscription',
  pushSubscriptionSchema,
);
