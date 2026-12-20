import { model, Schema, type HydratedDocument } from 'mongoose';
import {
  THEME_CHOICES,
  USER_ROLES,
  USER_STATUSES,
  type ThemeChoice,
  type UserRole,
  type UserStatus,
} from '@study-shack/shared';

// A login. The admin (the teacher) and every student each have one.
// A student's academy details (branch, class, parent) live in the `students` collection (Phase 6).
export interface User {
  role: UserRole;
  username: string;
  passwordHash: string;
  name: string;
  email?: string | null;
  phone?: string | null;
  status: UserStatus;
  // True after the admin resets a student's password: they must choose their own next.
  mustChangePassword: boolean;
  // Wrong passwords in a row. At 5 the account locks for 15 minutes.
  failedLogins: number;
  lockedUntil?: Date | null;
  lastLoginAt?: Date | null;
  passwordChangedAt?: Date | null;
  preferences: {
    theme: ThemeChoice;
    reduceMotion: boolean;
  };
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<User>(
  {
    role: { type: String, enum: USER_ROLES, required: true },
    username: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, lowercase: true, trim: true, default: null },
    phone: { type: String, trim: true, default: null },
    status: { type: String, enum: USER_STATUSES, required: true, default: 'pending' },
    mustChangePassword: { type: Boolean, default: false },
    failedLogins: { type: Number, default: 0 },
    lockedUntil: { type: Date, default: null },
    lastLoginAt: { type: Date, default: null },
    passwordChangedAt: { type: Date, default: null },
    preferences: {
      theme: { type: String, enum: THEME_CHOICES, default: 'system' },
      reduceMotion: { type: Boolean, default: false },
    },
  },
  { timestamps: true },
);

export type UserDocument = HydratedDocument<User>;
export const UserModel = model<User>('User', userSchema);
