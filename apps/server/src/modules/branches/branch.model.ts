import { model, Schema, type HydratedDocument } from 'mongoose';
import type { BlockedDate, WeeklyHours } from '@study-shack/shared';

// One tuition centre of the academy.
export interface Branch {
  name: string;
  // The part of the branch page's address: /centers/<slug>. It never changes once set,
  // so links that people saved keep working after a rename.
  slug: string;
  description: string;
  headTeacherName: string;
  timingsText: string;
  address: {
    line1: string;
    area: string;
    city: string;
    state: string;
    pincode: string;
  };
  // The city in lowercase, for the "in my city" filter.
  cityKey: string;
  // GeoJSON. Note the order: [longitude, latitude].
  location: {
    type: 'Point';
    coordinates: [number, number];
  };
  phone: string;
  whatsapp?: string | null;
  email?: string | null;
  photos: Array<{ key: string; width: number; height: number }>;
  isActive: boolean;
  // When the teacher takes meetings here. Branches saved before appointments existed
  // do not have it, which means "no hours yet".
  appointmentHours?: {
    weekly: WeeklyHours[];
    blockedDates: BlockedDate[];
  };
  createdAt: Date;
  updatedAt: Date;
}

const branchSchema = new Schema<Branch>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true },
    description: { type: String, default: '' },
    headTeacherName: { type: String, default: '' },
    timingsText: { type: String, default: '' },
    address: {
      line1: { type: String, required: true },
      area: { type: String, required: true },
      city: { type: String, required: true },
      state: { type: String, required: true },
      pincode: { type: String, required: true },
    },
    cityKey: { type: String, required: true, index: true },
    location: {
      type: { type: String, enum: ['Point'], required: true, default: 'Point' },
      coordinates: { type: [Number], required: true },
    },
    phone: { type: String, required: true },
    whatsapp: { type: String, default: null },
    email: { type: String, default: null },
    photos: {
      type: [
        {
          _id: false,
          key: { type: String, required: true },
          width: { type: Number, required: true },
          height: { type: Number, required: true },
        },
      ],
      default: [],
    },
    isActive: { type: Boolean, default: true },
    appointmentHours: {
      weekly: {
        type: [
          {
            _id: false,
            // 0 is Sunday.
            weekday: { type: Number, required: true, min: 0, max: 6 },
            // Clock times in India, as "HH:mm".
            start: { type: String, required: true },
            end: { type: String, required: true },
          },
        ],
        default: [],
      },
      blockedDates: {
        type: [
          {
            _id: false,
            // A calendar day in India, as "YYYY-MM-DD".
            date: { type: String, required: true },
            reason: { type: String, default: '' },
          },
        ],
        default: [],
      },
    },
  },
  { timestamps: true },
);

// A 2dsphere index lets MongoDB answer "what is near this point?" on a globe.
// $geoNear refuses to run without it.
branchSchema.index({ location: '2dsphere' });

export type BranchDocument = HydratedDocument<Branch>;
export const BranchModel = model<Branch>('Branch', branchSchema);
