import { z } from 'zod';
import { appointmentSettingsSchema } from './appointments.js';
import {
  emailSchema,
  emptyAsUndefined,
  optionalTextSchema,
  phoneSchema,
  textSchema,
} from './common.js';

// The academy's own details, shown in the footer, on Contact us and in emails, and the
// rules for booking a meeting. Later phases add more settings (UPI details) beside these.

// PUT /admin/settings
export const academySettingsInputSchema = z.object({
  academyName: textSchema('the academy name', 2, 80),
  contact: z.object({
    phone: emptyAsUndefined(phoneSchema),
    email: emptyAsUndefined(emailSchema),
    address: optionalTextSchema(300),
  }),
  // Left out by a client that does not edit them: they then stay as they are.
  appointments: appointmentSettingsSchema.optional(),
});
export type AcademySettingsInput = z.infer<typeof academySettingsInputSchema>;
export type AcademySettingsFormValues = z.input<typeof academySettingsInputSchema>;

// GET /admin/settings and GET /public/academy
export const academySettingsSchema = z.object({
  academyName: z.string(),
  contact: z.object({
    phone: z.string().nullable(),
    email: z.string().nullable(),
    address: z.string(),
  }),
  appointments: appointmentSettingsSchema,
});
export type AcademySettings = z.infer<typeof academySettingsSchema>;
