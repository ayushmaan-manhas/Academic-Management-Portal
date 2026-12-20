import { model, Schema, type Types } from 'mongoose';
import { CONTACT_STATUSES, type ContactStatus } from '@study-shack/shared';

// A message sent through the Contact us page.
export interface ContactMessage {
  name: string;
  phone: string;
  email: string;
  branchId?: Types.ObjectId | null;
  subject: string;
  message: string;
  status: ContactStatus;
  // A private note for the admin. The sender never sees it.
  adminNote: string;
  replies: Array<{ body: string; sentAt: Date; sentBy: Types.ObjectId }>;
  ip?: string | null;
  userAgent?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const contactMessageSchema = new Schema<ContactMessage>(
  {
    name: { type: String, required: true },
    phone: { type: String, required: true },
    email: { type: String, required: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', default: null },
    subject: { type: String, required: true },
    message: { type: String, required: true },
    status: { type: String, enum: CONTACT_STATUSES, default: 'new' },
    adminNote: { type: String, default: '' },
    replies: {
      type: [
        {
          _id: false,
          body: { type: String, required: true },
          sentAt: { type: Date, required: true },
          sentBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        },
      ],
      default: [],
    },
    ip: { type: String, default: null },
    userAgent: { type: String, default: null },
  },
  { timestamps: true },
);

// The inbox lists one status at a time, newest first.
contactMessageSchema.index({ status: 1, createdAt: -1 });

export const ContactMessageModel = model<ContactMessage>('ContactMessage', contactMessageSchema);
