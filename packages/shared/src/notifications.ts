import { z } from 'zod';
import { emptyAsUndefined, objectIdSchema, textSchema } from './common.js';
import { classLevelSchema } from './courses.js';
import type { FeeDueChange } from './fees.js';
import { paginationQuerySchema } from './pagination.js';

// Notifications: a message the teacher sends to students, and the automatic ones the
// system sends (a new registration, an appointment confirmed).
//
// A notification is written once. Each person it goes to gets their own inbox item,
// which holds whether they have read it.

export const NOTIFICATION_KINDS = ['announcement', 'fee_reminder', 'system'] as const;
export const notificationKindSchema = z.enum(NOTIFICATION_KINDS);
export type NotificationKind = z.infer<typeof notificationKindSchema>;

// Who a message from the teacher can go to.
export const AUDIENCE_TYPES = ['student', 'students', 'branch', 'course', 'class', 'all'] as const;
export type AudienceType = (typeof AUDIENCE_TYPES)[number];

export const AUDIENCE_TYPE_LABELS: Record<AudienceType, string> = {
  student: 'One student',
  students: 'Chosen students',
  branch: 'A branch',
  course: 'A course',
  class: 'A board and class',
  all: 'Everyone',
};

export const MAX_PICKED_STUDENTS = 200;
export const MAX_NOTIFICATION_IMAGES = 5;
export const NOTIFICATION_IMAGE_MAX_MB = 5;

// The ids here are student record ids (as in /admin/students/:id), not login ids.
export const audienceSchema = z.discriminatedUnion(
  'type',
  [
    z.object({ type: z.literal('student'), studentId: objectIdSchema }),
    z.object({
      type: z.literal('students'),
      studentIds: z
        .array(objectIdSchema)
        .min(1, 'Choose at least one student.')
        .max(MAX_PICKED_STUDENTS, `Choose at most ${MAX_PICKED_STUDENTS} students.`)
        .refine((ids) => new Set(ids).size === ids.length, {
          message: 'The same student is listed twice.',
        }),
    }),
    z.object({ type: z.literal('branch'), branchId: objectIdSchema }),
    z.object({ type: z.literal('course'), courseId: objectIdSchema }),
    z.object({
      type: z.literal('class'),
      board: textSchema('the board', 1, 20),
      classLevel: classLevelSchema,
    }),
    z.object({ type: z.literal('all') }),
  ],
  'Choose who the message is for.',
);
export type Audience = z.infer<typeof audienceSchema>;

// The message itself, as the compose form holds it.
export const notificationMessageSchema = z.object({
  title: textSchema('a title', 2, 120),
  // Plain text. Line breaks are kept and web addresses become links when it is shown.
  body: textSchema('the message', 2, 4000),
  // An optional web link, shown as a button under the message. Only http and https.
  link: emptyAsUndefined(
    z
      .string()
      .trim()
      .max(500, 'Use at most 500 characters.')
      .pipe(
        z.url({
          protocol: /^https?$/,
          error: 'Enter a full web address that starts with https:// or http://.',
        }),
      ),
  ),
  // Also email it to each student's and parent's address.
  sendEmail: z.boolean().default(false),
});
export type NotificationMessageInput = z.infer<typeof notificationMessageSchema>;
export type NotificationMessageFormValues = z.input<typeof notificationMessageSchema>;

// POST /admin/notifications. It is sent as a form with files: this object as JSON in the
// "payload" field, and up to five photos in "images".
export const notificationInputSchema = notificationMessageSchema.extend({
  audience: audienceSchema,
});
export type NotificationInput = z.infer<typeof notificationInputSchema>;

// POST /admin/notifications/preview: who would get a message, before it is sent.
export const audiencePreviewInputSchema = z.object({ audience: audienceSchema });
export const audiencePreviewSchema = z.object({
  // How many active students the audience holds.
  count: z.number(),
  // How many of them can be reached by email (their own address or a parent's).
  withEmail: z.number(),
  // The audience in words: "CBSE-8-Mathematics", "Sector 17, Chandigarh", "3 students".
  label: z.string(),
});
export type AudiencePreview = z.infer<typeof audiencePreviewSchema>;

export const notificationImageSchema = z.object({
  key: z.string(),
  // Where to fetch it, under /api/v1. The request must carry the login.
  url: z.string(),
  width: z.number(),
  height: z.number(),
});
export type NotificationImage = z.infer<typeof notificationImageSchema>;

// ---------- The inbox (both roles) ----------

// One message in someone's inbox.
export const inboxItemSchema = z.object({
  id: z.string(),
  notificationId: z.string(),
  kind: notificationKindSchema,
  // For automatic messages, what happened: "registration.received".
  event: z.string().nullable(),
  title: z.string(),
  body: z.string(),
  images: z.array(notificationImageSchema),
  // A web address (https://...), or a page of this site ("/admin/registrations").
  link: z.string().nullable(),
  createdAt: z.string(),
  readAt: z.string().nullable(),
});
export type InboxItem = z.infer<typeof inboxItemSchema>;

// GET /me/notifications?unread=true&page=
export const inboxListQuerySchema = paginationQuerySchema.extend({
  unread: emptyAsUndefined(z.enum(['true', 'false'])),
});
export type InboxListQuery = z.infer<typeof inboxListQuerySchema>;

// GET /me/notifications/unread-count
export const unreadCountSchema = z.object({ unread: z.number() });
export type UnreadCount = z.infer<typeof unreadCountSchema>;

export const inboxItemParamsSchema = z.object({ id: objectIdSchema });

// ---------- Sent history (admin) ----------

export const EMAIL_STATUSES = ['none', 'queued', 'sent', 'failed'] as const;
export type EmailStatus = (typeof EMAIL_STATUSES)[number];

// A message the teacher sent, with how far it has been read.
export const sentNotificationSchema = z.object({
  id: z.string(),
  kind: notificationKindSchema,
  title: z.string(),
  body: z.string(),
  images: z.array(notificationImageSchema),
  link: z.string().nullable(),
  audience: z.object({ type: z.string(), label: z.string() }),
  sendEmail: z.boolean(),
  recipientCount: z.number(),
  readCount: z.number(),
  createdAt: z.string(),
});
export type SentNotification = z.infer<typeof sentNotificationSchema>;

export const notificationIdParamsSchema = z.object({ id: objectIdSchema });

// GET /admin/notifications?page=
export const sentListQuerySchema = paginationQuerySchema;
export type SentListQuery = z.infer<typeof sentListQuerySchema>;

// GET /admin/notifications/:id/recipients?read=unread&page=
export const recipientListQuerySchema = paginationQuerySchema.extend({
  read: emptyAsUndefined(z.enum(['read', 'unread'])),
});
export type RecipientListQuery = z.infer<typeof recipientListQuerySchema>;

export const notificationRecipientSchema = z.object({
  id: z.string(),
  // The student's record, for a link to their page. Null if the record is gone.
  studentId: z.string().nullable(),
  name: z.string(),
  admissionNo: z.string().nullable(),
  readAt: z.string().nullable(),
  emailStatus: z.enum(EMAIL_STATUSES),
});
export type NotificationRecipient = z.infer<typeof notificationRecipientSchema>;

// GET /files/notifications/:notificationId/:key
export const notificationFileParamsSchema = z.object({
  notificationId: objectIdSchema,
  key: z.string().regex(/^[A-Za-z0-9_-]{10,60}\.webp$/),
});

// ---------- Live updates (Socket.io) ----------

// The numbers beside the admin's menu entries.
export interface AdminQueueCounts {
  registrations: number;
  appointments: number;
  messages: number;
  // Payments the students have reported and the teacher has not checked yet.
  payments: number;
}

export interface CountsUpdate {
  // The person's unread notifications.
  unread?: number;
  // For the admin: what is waiting in each queue.
  queues?: AdminQueueCounts;
}

// What the server sends over the live connection, and what each event carries.
export interface ServerToClientEvents {
  'notification:new': (item: InboxItem) => void;
  'counts:update': (counts: CountsUpdate) => void;
  'appointment:updated': (change: { id: string }) => void;
  'payment:updated': (change: FeeDueChange) => void;
}
