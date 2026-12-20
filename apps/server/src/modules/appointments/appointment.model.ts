import { model, Schema, type Types } from 'mongoose';
import {
  APPOINTMENT_PURPOSES,
  APPOINTMENT_RELATIONS,
  APPOINTMENT_STATUSES,
  type AppointmentPurpose,
  type AppointmentRelation,
  type AppointmentStatus,
} from '@study-shack/shared';

// A meeting with the teacher at one branch.
export interface Appointment {
  branchId: Types.ObjectId;
  // The teacher. One teacher runs every branch, so their time is what gets booked.
  hostUserId: Types.ObjectId;
  // Moments in time (UTC).
  startAt: Date;
  endAt: Date;
  visitor: {
    name: string;
    relation: AppointmentRelation;
    phone: string;
    email: string;
    board: string;
    classLevel: string;
  };
  purpose: AppointmentPurpose;
  message: string;
  // Set when a signed-in student made the booking.
  studentUserId?: Types.ObjectId | null;
  status: AppointmentStatus;
  // True while the booking holds its slot: pending or confirmed. It exists only so the
  // unique index below can be limited to "live" bookings with a simple equality.
  isActive: boolean;
  // The SHA-256 hashes of the secrets in the visitor's manage links. Each email about
  // the booking carries its own link, and all of them work. The secrets themselves are
  // only ever in those emails.
  manageTokenHashes: string[];
  adminNote: string;
  cancelReason?: string | null;
  cancelledBy?: 'visitor' | 'admin' | null;
  // When the "your meeting is tomorrow" email was queued (or was judged unnecessary).
  reminderSentAt?: Date | null;
  ip?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const appointmentSchema = new Schema<Appointment>(
  {
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true },
    hostUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    visitor: {
      name: { type: String, required: true },
      relation: { type: String, enum: APPOINTMENT_RELATIONS, required: true },
      phone: { type: String, required: true },
      email: { type: String, required: true },
      board: { type: String, default: '' },
      classLevel: { type: String, default: '' },
    },
    purpose: { type: String, enum: APPOINTMENT_PURPOSES, required: true },
    message: { type: String, default: '' },
    studentUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    status: { type: String, enum: APPOINTMENT_STATUSES, required: true, default: 'pending' },
    isActive: { type: Boolean, required: true, default: true },
    manageTokenHashes: { type: [String], default: [] },
    adminNote: { type: String, default: '' },
    cancelReason: { type: String, default: null },
    cancelledBy: { type: String, enum: ['visitor', 'admin', null], default: null },
    reminderSentAt: { type: Date, default: null },
    ip: { type: String, default: null },
  },
  { timestamps: true },
);

// No double booking. The database itself refuses a second live booking that starts at
// the same moment for the same teacher, whichever branch it is for. Two people pressing
// "Book" in the same instant cannot both get the slot, because the check and the write
// are one step inside MongoDB.
//
// It is a "partial" index: it only covers documents where isActive is true, so a
// cancelled booking does not stop someone else taking the time.
appointmentSchema.index(
  { hostUserId: 1, startAt: 1 },
  { unique: true, partialFilterExpression: { isActive: true } },
);
// The admin's list: one status, in time order, sometimes one branch.
appointmentSchema.index({ status: 1, startAt: 1 });
appointmentSchema.index({ branchId: 1, startAt: 1 });
// Opening a manage link looks the booking up by the hash of the link's secret.
appointmentSchema.index({ manageTokenHashes: 1 });
// A student's own bookings.
appointmentSchema.index({ studentUserId: 1, startAt: -1 });

export const AppointmentModel = model<Appointment>('Appointment', appointmentSchema);
