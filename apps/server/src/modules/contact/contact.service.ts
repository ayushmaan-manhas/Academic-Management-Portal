import type { QueryFilter } from 'mongoose';
import type {
  ContactFormInput,
  ContactListQuery,
  ContactMessage as ContactMessageView,
  ContactReplyInput,
  ContactUpdateInput,
} from '@study-shack/shared';
import { getEnv } from '../../config/env.js';
import { enqueueEmail } from '../../jobs/queue.js';
import type { PageMeta } from '../../lib/api-response.js';
import { AppError } from '../../lib/app-error.js';
import {
  contactAdminEmail,
  contactReceivedEmail,
  contactReplyEmail,
} from '../../lib/mail/templates.js';
import type { RequestInfo } from '../../lib/request-info.js';
import { afterCommit, withTransaction } from '../../lib/with-transaction.js';
import { recordAudit } from '../audit/audit.service.js';
import { notifyAdmins, pushAdminCounts } from '../notifications/notification.service.js';
import { BranchModel } from '../branches/branch.model.js';
import type { Actor } from '../branches/branch.service.js';
import { UserModel } from '../users/user.model.js';
import { ContactMessageModel, type ContactMessage } from './contact-message.model.js';

type StoredMessage = ContactMessage & { _id: unknown };

const notFound = (): AppError =>
  new AppError(404, 'MESSAGE_NOT_FOUND', 'This message was not found.');

// Turns stored messages into what the inbox shows, looking up branch and sender names once.
async function present(messages: StoredMessage[]): Promise<ContactMessageView[]> {
  const branchIds = [...new Set(messages.flatMap((m) => (m.branchId ? [String(m.branchId)] : [])))];
  const userIds = [
    ...new Set(messages.flatMap((m) => m.replies.map((reply) => String(reply.sentBy)))),
  ];
  const [branches, users] = await Promise.all([
    BranchModel.find({ _id: { $in: branchIds } }, { name: 1 }).lean(),
    UserModel.find({ _id: { $in: userIds } }, { name: 1 }).lean(),
  ]);
  const branchName = new Map(branches.map((branch) => [String(branch._id), branch.name]));
  const userName = new Map(users.map((user) => [String(user._id), user.name]));

  return messages.map((message) => {
    const branchId = message.branchId ? String(message.branchId) : null;
    const name = branchId ? branchName.get(branchId) : undefined;
    return {
      id: String(message._id),
      name: message.name,
      phone: message.phone,
      email: message.email,
      // A branch deleted since the message was sent is shown as "no branch".
      branch: branchId && name ? { id: branchId, name } : null,
      subject: message.subject,
      message: message.message,
      status: message.status,
      adminNote: message.adminNote,
      replies: message.replies.map((reply) => ({
        body: reply.body,
        sentAt: reply.sentAt.toISOString(),
        sentByName: userName.get(String(reply.sentBy)) ?? null,
      })),
      createdAt: message.createdAt.toISOString(),
    };
  });
}

// The Contact us form. Saves the message, tells the admin by email, and sends the
// sender a confirmation. All three happen together or not at all.
export async function submitContactMessage(
  input: ContactFormInput,
  info: RequestInfo,
): Promise<void> {
  // The honeypot field is invisible to people. A program filled it in, so drop the
  // message, but answer as if it worked so the program learns nothing.
  if (input.website && input.website.trim() !== '') return;

  const branch = input.branchId
    ? await BranchModel.findOne({ _id: input.branchId, isActive: true }, { name: 1 }).lean()
    : null;
  if (input.branchId && !branch) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', {
      branchId: ['Choose a branch from the list.'],
    });
  }

  const admins = await UserModel.find(
    { role: 'admin', status: 'active', email: { $type: 'string' } },
    { email: 1 },
  ).lean();
  const adminEmails = admins.flatMap((admin) => (admin.email ? [admin.email] : []));

  await withTransaction(async (session) => {
    await ContactMessageModel.create(
      [
        {
          name: input.name,
          phone: input.phone,
          email: input.email,
          branchId: branch?._id ?? null,
          subject: input.subject,
          message: input.message,
          ip: info.ip,
          userAgent: info.userAgent,
        },
      ],
      { session },
    );
    await notifyAdmins(
      {
        event: 'contact.received',
        title: 'New message',
        body: `${input.name} wrote: ${input.subject}`,
        link: '/admin/messages',
      },
      session,
    );
    await enqueueEmail(
      contactReceivedEmail({ to: [input.email], name: input.name, subject: input.subject }),
      session,
    );
    if (adminEmails.length > 0) {
      await enqueueEmail(
        contactAdminEmail({
          to: adminEmails,
          name: input.name,
          phone: input.phone,
          email: input.email,
          branchName: branch?.name ?? null,
          subject: input.subject,
          message: input.message,
          link: `${getEnv().WEB_ORIGIN}/admin/messages`,
        }),
        session,
      );
    }
  });
}

export async function listContactMessages(
  query: ContactListQuery,
): Promise<{ items: ContactMessageView[]; meta: PageMeta }> {
  const filter: QueryFilter<ContactMessage> = {};
  if (query.status) filter.status = query.status;

  const [messages, total] = await Promise.all([
    ContactMessageModel.find(filter)
      .sort({ createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    ContactMessageModel.countDocuments(filter),
  ]);
  return {
    items: await present(messages),
    meta: { page: query.page, limit: query.limit, total },
  };
}

const STATUS_WORDS = { new: 'new', replied: 'replied', closed: 'closed' } as const;

export async function updateContactMessage(
  id: string,
  input: ContactUpdateInput,
  actor: Actor,
): Promise<ContactMessageView> {
  const message = await withTransaction(async (session) => {
    const updated = await ContactMessageModel.findByIdAndUpdate(
      id,
      {
        $set: {
          ...(input.status !== undefined ? { status: input.status } : {}),
          ...(input.adminNote !== undefined ? { adminNote: input.adminNote } : {}),
        },
      },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) throw notFound();
    await recordAudit(
      {
        actorId: actor.id,
        action: 'contact_message.updated',
        entity: 'contact_message',
        entityId: id,
        summary:
          input.status !== undefined
            ? `Marked the message from ${updated.name} as ${STATUS_WORDS[input.status]}.`
            : `Edited the note on the message from ${updated.name}.`,
        ip: actor.ip,
      },
      session,
    );
    if (input.status !== undefined) afterCommit(session, pushAdminCounts);
    return updated;
  });
  const [view] = await present([message]);
  if (!view) throw notFound();
  return view;
}

// Emails the admin's reply to the sender and marks the message as replied.
export async function replyToContactMessage(
  id: string,
  input: ContactReplyInput,
  actor: Actor,
): Promise<ContactMessageView> {
  const message = await withTransaction(async (session) => {
    const updated = await ContactMessageModel.findByIdAndUpdate(
      id,
      {
        $push: { replies: { body: input.body, sentAt: new Date(), sentBy: actor.id } },
        $set: { status: 'replied' },
      },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) throw notFound();
    await enqueueEmail(
      contactReplyEmail({
        to: [updated.email],
        name: updated.name,
        subject: updated.subject,
        reply: input.body,
        originalMessage: updated.message,
      }),
      session,
    );
    await recordAudit(
      {
        actorId: actor.id,
        action: 'contact_message.replied',
        entity: 'contact_message',
        entityId: id,
        summary: `Replied by email to the message from ${updated.name}.`,
        ip: actor.ip,
      },
      session,
    );
    afterCommit(session, pushAdminCounts);
    return updated;
  });
  const [view] = await present([message]);
  if (!view) throw notFound();
  return view;
}
