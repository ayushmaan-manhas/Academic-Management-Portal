import { model, Schema, type HydratedDocument, type Types } from 'mongoose';
import {
  EMAIL_STATUSES,
  NOTIFICATION_KINDS,
  type EmailStatus,
  type NotificationKind,
} from '@study-shack/shared';

// Who a notification went to, as it was at the moment of sending. The label is kept in
// words ("CBSE-8-Mathematics"), so the sent history still reads right after a course is
// renamed or a branch is deleted.
export interface StoredAudience {
  // One of the compose choices, or 'admins' / 'user' for an automatic message.
  type: string;
  label: string;
  // The students, branch or course it names, when it names any.
  ids: Types.ObjectId[];
  board?: string | null;
  classLevel?: string | null;
}

// A message, written once. The people it went to each have an inbox item.
export interface Notification {
  kind: NotificationKind;
  // For automatic messages, what happened: "registration.received".
  event?: string | null;
  title: string;
  body: string;
  images: Array<{ key: string; width: number; height: number }>;
  // A web address, or a page of this site ("/admin/registrations").
  link?: string | null;
  audience: StoredAudience;
  sendEmail: boolean;
  recipientCount: number;
  createdBy?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<Notification>(
  {
    kind: { type: String, enum: NOTIFICATION_KINDS, required: true },
    event: { type: String, default: null },
    title: { type: String, required: true, trim: true },
    body: { type: String, required: true },
    images: {
      type: [
        new Schema(
          {
            key: { type: String, required: true },
            width: { type: Number, required: true },
            height: { type: Number, required: true },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    link: { type: String, default: null },
    audience: {
      type: { type: String, required: true },
      label: { type: String, required: true },
      ids: { type: [Schema.Types.ObjectId], default: [] },
      board: { type: String, default: null },
      classLevel: { type: String, default: null },
    },
    sendEmail: { type: Boolean, default: false },
    recipientCount: { type: Number, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
  },
  { timestamps: true },
);

// The sent history: the teacher's messages, newest first.
notificationSchema.index({ kind: 1, createdAt: -1 });

export type NotificationDocument = HydratedDocument<Notification>;
export const NotificationModel = model<Notification>('Notification', notificationSchema);

// One person's copy of a notification: whether they have read it, and how its email went.
export interface InboxItem {
  notificationId: Types.ObjectId;
  userId: Types.ObjectId;
  readAt?: Date | null;
  emailStatus: EmailStatus;
  // A link of this person's own, used in place of the notification's link. A fee
  // reminder goes to many students, and each one opens their own fee.
  link?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const inboxSchema = new Schema<InboxItem>(
  {
    notificationId: { type: Schema.Types.ObjectId, ref: 'Notification', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    readAt: { type: Date, default: null },
    emailStatus: { type: String, enum: EMAIL_STATUSES, default: 'none' },
    link: { type: String, default: null },
  },
  { timestamps: true, collection: 'inbox' },
);

// A person's inbox, newest first.
inboxSchema.index({ userId: 1, createdAt: -1 });
// Their unread count.
inboxSchema.index({ userId: 1, readAt: 1 });
// A message's recipients, and "has this person got this message?". Unique, so sending
// can never give one person the same message twice.
inboxSchema.index({ notificationId: 1, userId: 1 }, { unique: true });

export type InboxDocument = HydratedDocument<InboxItem>;
export const InboxModel = model<InboxItem>('InboxItem', inboxSchema);
