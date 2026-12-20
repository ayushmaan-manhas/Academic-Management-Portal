import { access } from 'node:fs/promises';
import { Types, type ClientSession, type QueryFilter } from 'mongoose';
import {
  MAX_NOTIFICATION_IMAGES,
  type AdminQueueCounts,
  type Audience,
  type AudiencePreview,
  type InboxItem as InboxItemView,
  type InboxListQuery,
  type NotificationInput,
  type NotificationKind,
  type NotificationRecipient,
  type RecipientListQuery,
  type SentListQuery,
  type SentNotification,
  type UserRole,
} from '@study-shack/shared';
import { getEnv } from '../../config/env.js';
import { enqueueEmail } from '../../jobs/queue.js';
import type { PageMeta } from '../../lib/api-response.js';
import { AppError } from '../../lib/app-error.js';
import { deletePrivateFile, privateFilePath, savePrivateFile } from '../../lib/files.js';
import { processImage } from '../../lib/images.js';
import { logger } from '../../lib/logger.js';
import type { MailMessage } from '../../lib/mail/mailer.js';
import { announcementEmail } from '../../lib/mail/templates.js';
import { afterCommit, withTransaction } from '../../lib/with-transaction.js';
import { realtime } from '../../realtime/hub.js';
import { AppointmentModel } from '../appointments/appointment.model.js';
import { recordAudit } from '../audit/audit.service.js';
import type { Actor } from '../branches/branch.service.js';
import { ContactMessageModel } from '../contact/contact-message.model.js';
import { PaymentModel } from '../fees/payment.model.js';
import { pushBodyOf, pushLinkOf, queuePushes } from '../push/push.service.js';
import { EnrollmentModel } from '../students/enrollment.model.js';
import { StudentModel } from '../students/student.model.js';
import { UserModel } from '../users/user.model.js';
import { resolveAudience } from './audience.js';
import {
  InboxModel,
  NotificationModel,
  type InboxItem,
  type Notification,
  type StoredAudience,
} from './notification.model.js';

type StoredNotification = Notification & { _id: Types.ObjectId };
type StoredInboxItem = InboxItem & { _id: Types.ObjectId };

// Photos sent with a message sit in storage/private/notifications/.
const FOLDER = 'notifications';
const keyOf = (fileName: string): string => `${FOLDER}/${fileName}`;
const fileNameOf = (key: string): string => key.slice(FOLDER.length + 1);

const notFound = (): AppError =>
  new AppError(404, 'NOTIFICATION_NOT_FOUND', 'This notification was not found.');
const fileNotFound = (): AppError =>
  new AppError(404, 'FILE_NOT_FOUND', 'This file was not found.');

// The kinds the teacher sends herself. They make up the sent history.
const SENT_KINDS: NotificationKind[] = ['announcement', 'fee_reminder'];

// ---------- Shapes sent to the clients ----------

function imageViews(notification: StoredNotification): InboxItemView['images'] {
  return notification.images.map((image) => {
    const fileName = fileNameOf(image.key);
    return {
      key: fileName,
      url: `/files/notifications/${String(notification._id)}/${fileName}`,
      width: image.width,
      height: image.height,
    };
  });
}

function toInboxItem(item: StoredInboxItem, notification: StoredNotification): InboxItemView {
  return {
    id: String(item._id),
    notificationId: String(notification._id),
    kind: notification.kind,
    event: notification.event ?? null,
    title: notification.title,
    body: notification.body,
    images: imageViews(notification),
    link: item.link ?? notification.link ?? null,
    createdAt: item.createdAt.toISOString(),
    readAt: item.readAt ? item.readAt.toISOString() : null,
  };
}

function toSent(notification: StoredNotification, readCount: number): SentNotification {
  return {
    id: String(notification._id),
    kind: notification.kind,
    title: notification.title,
    body: notification.body,
    images: imageViews(notification),
    link: notification.link ?? null,
    audience: { type: notification.audience.type, label: notification.audience.label },
    sendEmail: notification.sendEmail,
    recipientCount: notification.recipientCount,
    readCount,
    createdAt: notification.createdAt.toISOString(),
  };
}

// ---------- Live updates ----------

export function unreadCountOf(userId: string): Promise<number> {
  return InboxModel.countDocuments({ userId, readAt: null });
}

// Tells a person's open tabs and devices their unread count, after it changed.
async function pushUnreadCount(userId: string): Promise<void> {
  realtime.toUser(userId, 'counts:update', { unread: await unreadCountOf(userId) });
}

export async function adminQueueCounts(): Promise<AdminQueueCounts> {
  const [registrations, appointments, messages, payments] = await Promise.all([
    UserModel.countDocuments({ role: 'student', status: 'pending' }),
    AppointmentModel.countDocuments({ status: 'pending' }),
    ContactMessageModel.countDocuments({ status: 'new' }),
    PaymentModel.countDocuments({ status: 'submitted' }),
  ]);
  return { registrations, appointments, messages, payments };
}

// Sends the admins the numbers beside their menu entries. Call it after something
// joined or left a queue. It never fails the caller: the numbers are a convenience.
export function pushAdminCounts(): void {
  adminQueueCounts()
    .then((queues) => realtime.toAdmins('counts:update', { queues }))
    .catch((err: unknown) => logger.warn({ err }, 'The queue counts could not be sent'));
}

// ---------- Writing a notification and its inbox items ----------

export interface DeliveryRecipient {
  userId: Types.ObjectId;
  name: string;
  emails: string[];
  // This person's own link, in place of the message's.
  link?: string;
  // This person's own email, in place of the usual one. Only used with `sendEmail`.
  mail?: MailMessage;
}

export interface Delivery {
  kind: NotificationKind;
  event?: string;
  title: string;
  body: string;
  link?: string | null;
  images?: Notification['images'];
  audience: StoredAudience;
  sendEmail?: boolean;
  createdBy?: string | null;
  recipients: DeliveryRecipient[];
}

// Saves one notification with an inbox item for each recipient and, when asked, queues
// an email for each. Once the transaction is saved, every recipient who is online is
// told. Sending to nobody saves nothing.
//
// This is a "fan-out": one message becomes one small record per person, so each person
// has their own read state, and counting unread items is a single index lookup.
export async function deliver(
  delivery: Delivery,
  session: ClientSession,
): Promise<StoredNotification> {
  const now = new Date();
  const [created] = await NotificationModel.create(
    [
      {
        kind: delivery.kind,
        event: delivery.event ?? null,
        title: delivery.title,
        body: delivery.body,
        link: delivery.link ?? null,
        images: delivery.images ?? [],
        audience: delivery.audience,
        sendEmail: delivery.sendEmail ?? false,
        recipientCount: delivery.recipients.length,
        createdBy: delivery.createdBy ?? null,
      },
    ],
    { session },
  );
  if (!created) throw new Error('The notification was not created.');
  const notification = created.toObject();

  const items: StoredInboxItem[] = delivery.recipients.map((recipient) => ({
    _id: new Types.ObjectId(),
    notificationId: notification._id,
    userId: recipient.userId,
    readAt: null,
    // "queued" only where there is an address to write to.
    emailStatus: delivery.sendEmail && recipient.emails.length > 0 ? 'queued' : 'none',
    link: recipient.link ?? null,
    createdAt: now,
    updatedAt: now,
  }));
  await InboxModel.insertMany(items, { session });

  // The same message as a push, for everyone who has notifications on on a device.
  await queuePushes(
    items.map((item) => ({
      userId: item.userId,
      message: {
        title: notification.title,
        body: pushBodyOf(notification.body),
        link: pushLinkOf(item.link ?? notification.link),
        tag: String(item._id),
      },
    })),
    session,
  );

  if (delivery.sendEmail) {
    const inboxLink = `${getEnv().WEB_ORIGIN}/student/notifications`;
    for (const [index, recipient] of delivery.recipients.entries()) {
      const item = items[index];
      if (!item || recipient.emails.length === 0) continue;
      await enqueueEmail(
        recipient.mail ??
          announcementEmail({
            to: recipient.emails,
            studentName: recipient.name,
            title: delivery.title,
            body: delivery.body,
            link: delivery.link ?? null,
            photoCount: delivery.images?.length ?? 0,
            inboxLink,
          }),
        session,
        { inboxId: String(item._id) },
      );
    }
  }

  afterCommit(session, () => {
    for (const item of items) {
      realtime.toUser(String(item.userId), 'notification:new', toInboxItem(item, notification));
    }
  });
  return notification;
}

// ---------- Messages from the teacher ----------

export async function previewAudience(audience: Audience): Promise<AudiencePreview> {
  const { recipients, stored } = await resolveAudience(audience);
  return {
    count: recipients.length,
    withEmail: recipients.filter((recipient) => recipient.emails.length > 0).length,
    label: stored.label,
  };
}

export async function sendNotification(
  input: NotificationInput,
  files: Buffer[],
  actor: Actor,
): Promise<SentNotification> {
  if (files.length > MAX_NOTIFICATION_IMAGES) {
    throw new AppError(
      400,
      'TOO_MANY_IMAGES',
      `A message can carry at most ${MAX_NOTIFICATION_IMAGES} photos.`,
    );
  }
  const { recipients, stored } = await resolveAudience(input.audience);
  if (recipients.length === 0) {
    throw new AppError(
      400,
      'NO_RECIPIENTS',
      'No active student matches this choice, so there is nobody to send it to.',
    );
  }

  // Check every file before saving any, so one bad file does not leave half an upload.
  const processed = await Promise.all(files.map((file) => processImage(file)));
  const images = await Promise.all(
    processed.map(async (image) => ({
      key: await savePrivateFile(FOLDER, 'webp', image.data),
      width: image.width,
      height: image.height,
    })),
  );

  try {
    const notification = await withTransaction(async (session) => {
      const saved = await deliver(
        {
          kind: 'announcement',
          title: input.title,
          body: input.body,
          link: input.link ?? null,
          images,
          audience: stored,
          sendEmail: input.sendEmail,
          createdBy: actor.id,
          recipients,
        },
        session,
      );
      await recordAudit(
        {
          actorId: actor.id,
          action: 'notification.sent',
          entity: 'notification',
          entityId: String(saved._id),
          summary: `Sent "${input.title}" to ${stored.label} (${recipients.length === 1 ? '1 student' : `${recipients.length} students`})${input.sendEmail ? ', also by email' : ''}.`,
          ip: actor.ip,
        },
        session,
      );
      return saved;
    });
    return toSent(notification, 0);
  } catch (error) {
    // The message was not saved, so do not leave its photos behind.
    await Promise.all(images.map((image) => deletePrivateFile(image.key)));
    throw error;
  }
}

async function readCounts(ids: Types.ObjectId[]): Promise<Map<string, number>> {
  const rows = await InboxModel.aggregate<{ _id: Types.ObjectId; count: number }>([
    { $match: { notificationId: { $in: ids }, readAt: { $ne: null } } },
    { $group: { _id: '$notificationId', count: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [String(row._id), row.count]));
}

// The teacher's own messages, newest first, each with how many people have read it.
export async function listSent(
  query: SentListQuery,
): Promise<{ items: SentNotification[]; meta: PageMeta }> {
  const filter: QueryFilter<Notification> = { kind: { $in: SENT_KINDS } };
  const [notifications, total] = await Promise.all([
    NotificationModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    NotificationModel.countDocuments(filter),
  ]);
  const counts = await readCounts(notifications.map((notification) => notification._id));
  return {
    items: notifications.map((notification) =>
      toSent(notification, counts.get(String(notification._id)) ?? 0),
    ),
    meta: { page: query.page, limit: query.limit, total },
  };
}

async function loadSent(id: string): Promise<StoredNotification> {
  const notification = await NotificationModel.findOne({
    _id: id,
    kind: { $in: SENT_KINDS },
  }).lean();
  if (!notification) throw notFound();
  return notification;
}

export async function getSent(id: string): Promise<SentNotification> {
  const notification = await loadSent(id);
  const counts = await readCounts([notification._id]);
  return toSent(notification, counts.get(String(notification._id)) ?? 0);
}

// Who a message went to, by name, with who has read it. `read=unread` answers "who has
// not seen this yet?".
export async function listRecipients(
  id: string,
  query: RecipientListQuery,
): Promise<{ items: NotificationRecipient[]; meta: PageMeta }> {
  const notification = await loadSent(id);
  const match: Record<string, unknown> = { notificationId: notification._id };
  if (query.read === 'read') match.readAt = { $ne: null };
  if (query.read === 'unread') match.readAt = null;

  interface Row {
    _id: Types.ObjectId;
    readAt: Date | null;
    emailStatus: InboxItem['emailStatus'];
    user: { name: string };
    student?: { _id: Types.ObjectId; admissionNo?: string };
  }
  const [rows, total] = await Promise.all([
    // $lookup is MongoDB's join: for each inbox item it fetches the matching user and
    // student record, so the list can be sorted by name in the database.
    InboxModel.aggregate<Row>([
      { $match: match },
      {
        $lookup: {
          from: UserModel.collection.name,
          localField: 'userId',
          foreignField: '_id',
          as: 'user',
        },
      },
      { $unwind: '$user' },
      { $sort: { 'user.name': 1, _id: 1 } },
      { $skip: (query.page - 1) * query.limit },
      { $limit: query.limit },
      {
        $lookup: {
          from: StudentModel.collection.name,
          localField: 'userId',
          foreignField: 'userId',
          as: 'student',
        },
      },
      { $unwind: { path: '$student', preserveNullAndEmptyArrays: true } },
    ]).collation({ locale: 'en', strength: 2 }),
    InboxModel.countDocuments(match),
  ]);

  return {
    items: rows.map((row) => ({
      id: String(row._id),
      studentId: row.student ? String(row.student._id) : null,
      name: row.user.name,
      admissionNo: row.student?.admissionNo ?? null,
      readAt: row.readAt ? row.readAt.toISOString() : null,
      emailStatus: row.emailStatus,
    })),
    meta: { page: query.page, limit: query.limit, total },
  };
}

// ---------- Automatic notifications ----------

export interface SystemMessage {
  // What happened, such as "registration.received".
  event: string;
  title: string;
  body: string;
  // The page of this site to open, such as "/admin/registrations".
  link?: string;
}

// Tells every admin, inside the caller's transaction. Their open tabs hear of it once
// the transaction is saved, together with the new queue counts.
export async function notifyAdmins(message: SystemMessage, session: ClientSession): Promise<void> {
  const admins = await UserModel.find({ role: 'admin', status: 'active' }, { name: 1 })
    .session(session)
    .lean();
  if (admins.length > 0) {
    await deliver(
      {
        kind: 'system',
        ...message,
        audience: { type: 'admins', label: 'The teacher', ids: [] },
        recipients: admins.map((admin) => ({ userId: admin._id, name: admin.name, emails: [] })),
      },
      session,
    );
  }
  afterCommit(session, pushAdminCounts);
}

// Tells one person, inside the caller's transaction.
export async function notifyUser(
  user: { _id: Types.ObjectId; name: string },
  message: SystemMessage,
  session: ClientSession,
): Promise<void> {
  await deliver(
    {
      kind: 'system',
      ...message,
      audience: { type: 'user', label: user.name, ids: [] },
      recipients: [{ userId: user._id, name: user.name, emails: [] }],
    },
    session,
  );
}

// Tells the students who are in a course now, inside the caller's transaction.
// Returns how many were told.
export async function notifyCourseStudents(
  course: { _id: Types.ObjectId; name: string },
  message: SystemMessage,
  session: ClientSession,
): Promise<number> {
  const studentIds = await EnrollmentModel.distinct('studentId', {
    courseId: course._id,
    isActive: true,
  }).session(session);
  const students = await StudentModel.find({ _id: { $in: studentIds } }, { userId: 1 })
    .session(session)
    .lean();
  const users = await UserModel.find(
    { _id: { $in: students.map((student) => student.userId) }, role: 'student', status: 'active' },
    { name: 1 },
  )
    .session(session)
    .lean();
  if (users.length === 0) return 0;
  await deliver(
    {
      kind: 'system',
      ...message,
      audience: { type: 'course', label: course.name, ids: [course._id] },
      recipients: users.map((user) => ({ userId: user._id, name: user.name, emails: [] })),
    },
    session,
  );
  return users.length;
}

// ---------- A person's own inbox ----------

export async function listInbox(
  userId: string,
  query: InboxListQuery,
): Promise<{ items: InboxItemView[]; meta: PageMeta }> {
  const filter: QueryFilter<InboxItem> = { userId };
  if (query.unread === 'true') filter.readAt = null;
  const [items, total] = await Promise.all([
    InboxModel.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    InboxModel.countDocuments(filter),
  ]);
  const notifications = await NotificationModel.find({
    _id: { $in: items.map((item) => item.notificationId) },
  }).lean();
  const byId = new Map(
    notifications.map((notification) => [String(notification._id), notification]),
  );
  return {
    items: items.flatMap((item) => {
      const notification = byId.get(String(item.notificationId));
      return notification ? [toInboxItem(item, notification)] : [];
    }),
    meta: { page: query.page, limit: query.limit, total },
  };
}

// Marks one of the person's own items as read. Someone else's item is "not found".
export async function markRead(userId: string, itemId: string): Promise<InboxItemView> {
  const item = await InboxModel.findOne({ _id: itemId, userId }).lean();
  if (!item) throw notFound();
  const notification = await NotificationModel.findById(item.notificationId).lean();
  if (!notification) throw notFound();
  if (item.readAt) return toInboxItem(item, notification);

  const readAt = new Date();
  // The filter keeps the first reading time if two tabs mark it at the same moment.
  await InboxModel.updateOne({ _id: item._id, readAt: null }, { $set: { readAt } });
  await pushUnreadCount(userId);
  return toInboxItem({ ...item, readAt }, notification);
}

export async function markAllRead(userId: string): Promise<{ unread: number }> {
  await InboxModel.updateMany({ userId, readAt: null }, { $set: { readAt: new Date() } });
  await pushUnreadCount(userId);
  return { unread: 0 };
}

// ---------- Photos ----------

// Finds the file behind /files/notifications/:notificationId/:key, after checking that
// the person asking may see it: an admin, or someone the message was sent to. Every
// refusal is the same "not found".
export async function findNotificationImage(
  notificationId: string,
  fileName: string,
  viewer: { id: string; role: UserRole },
): Promise<string> {
  const key = keyOf(fileName);
  const notification = await NotificationModel.exists({ _id: notificationId, 'images.key': key });
  if (!notification) throw fileNotFound();
  if (viewer.role !== 'admin') {
    const received = await InboxModel.exists({ notificationId, userId: viewer.id });
    if (!received) throw fileNotFound();
  }

  const filePath = privateFilePath(key);
  try {
    await access(filePath);
  } catch {
    throw fileNotFound();
  }
  return filePath;
}
