import { model, Schema } from 'mongoose';
import { DEFAULT_APPOINTMENT_SETTINGS, type AppointmentSettings } from '@study-shack/shared';

// The academy's settings: one document for the whole app.
export interface Settings {
  // Always 'main'. The unique index on it keeps the collection to a single document.
  key: string;
  academyName: string;
  contact: {
    phone?: string | null;
    email?: string | null;
    address: string;
  };
  // The rules for booking a meeting. Missing on a document saved before Phase 4.
  appointments?: AppointmentSettings;
  // Where students pay their fees. Missing on a document saved before Phase 8.
  upi?: {
    id?: string | null;
    // The name the student's UPI app shows before they pay.
    payeeName?: string;
    // The QR code, a file in private storage.
    qrImage?: { key: string; width: number; height: number } | null;
  };
  // Missing on a document saved before Phase 9.
  attendance?: {
    // Email the family when a student is marked absent.
    emailParentOnAbsent?: boolean;
  };
  // When the list of rules last changed in any way. Students see it as "last updated".
  rulesUpdatedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const settingsSchema = new Schema<Settings>(
  {
    key: { type: String, required: true, unique: true, default: 'main' },
    academyName: { type: String, required: true, default: 'The Study Shack' },
    contact: {
      phone: { type: String, default: null },
      email: { type: String, default: null },
      address: { type: String, default: '' },
    },
    appointments: {
      slotMinutes: { type: Number, default: DEFAULT_APPOINTMENT_SETTINGS.slotMinutes },
      bookingWindowDays: { type: Number, default: DEFAULT_APPOINTMENT_SETTINGS.bookingWindowDays },
      minNoticeHours: { type: Number, default: DEFAULT_APPOINTMENT_SETTINGS.minNoticeHours },
    },
    upi: {
      id: { type: String, default: null },
      payeeName: { type: String, default: 'The Study Shack' },
      qrImage: {
        type: new Schema(
          {
            key: { type: String, required: true },
            width: { type: Number, required: true },
            height: { type: Number, required: true },
          },
          { _id: false },
        ),
        default: null,
      },
    },
    attendance: {
      emailParentOnAbsent: { type: Boolean, default: false },
    },
    rulesUpdatedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export const SettingsModel = model<Settings>('Settings', settingsSchema);
