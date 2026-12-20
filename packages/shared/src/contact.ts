import { z } from 'zod';
import {
  emailSchema,
  emptyAsUndefined,
  objectIdSchema,
  phoneSchema,
  textSchema,
} from './common.js';
import { paginationQuerySchema } from './pagination.js';

export const CONTACT_STATUSES = ['new', 'replied', 'closed'] as const;
export const contactStatusSchema = z.enum(CONTACT_STATUSES);
export type ContactStatus = z.infer<typeof contactStatusSchema>;

// POST /contact: the form on the Contact us page.
export const contactFormSchema = z.object({
  name: textSchema('your name', 2, 80),
  phone: phoneSchema,
  email: emailSchema,
  branchId: emptyAsUndefined(objectIdSchema),
  subject: textSchema('a subject', 3, 120),
  message: z
    .string()
    .trim()
    .min(10, 'Tell us a little more, in at least 10 characters.')
    .max(2000, 'Use at most 2,000 characters.'),
  // A "honeypot": a field people never see. Programs that fill in every field give
  // themselves away by filling this one, and their message is quietly dropped.
  website: z.string().max(200).optional(),
});
export type ContactFormInput = z.infer<typeof contactFormSchema>;
export type ContactFormValues = z.input<typeof contactFormSchema>;

// A message as the admin's inbox shows it.
export const contactMessageSchema = z.object({
  id: z.string(),
  name: z.string(),
  phone: z.string(),
  email: z.string(),
  branch: z.object({ id: z.string(), name: z.string() }).nullable(),
  subject: z.string(),
  message: z.string(),
  status: contactStatusSchema,
  adminNote: z.string(),
  replies: z.array(
    z.object({ body: z.string(), sentAt: z.string(), sentByName: z.string().nullable() }),
  ),
  createdAt: z.string(),
});
export type ContactMessage = z.infer<typeof contactMessageSchema>;

// GET /admin/contact-messages?status=&page=
export const contactListQuerySchema = paginationQuerySchema.extend({
  status: emptyAsUndefined(contactStatusSchema),
});
export type ContactListQuery = z.infer<typeof contactListQuerySchema>;

// PATCH /admin/contact-messages/:id
export const contactUpdateSchema = z
  .object({
    status: contactStatusSchema.optional(),
    adminNote: z.string().trim().max(2000, 'Use at most 2,000 characters.').optional(),
  })
  .refine((value) => value.status !== undefined || value.adminNote !== undefined, {
    message: 'Nothing to change.',
  });
export type ContactUpdateInput = z.infer<typeof contactUpdateSchema>;

// POST /admin/contact-messages/:id/reply
export const contactReplySchema = z.object({
  body: z
    .string()
    .trim()
    .min(10, 'Write a reply of at least 10 characters.')
    .max(5000, 'Use at most 5,000 characters.'),
});
export type ContactReplyInput = z.infer<typeof contactReplySchema>;

export const contactIdParamsSchema = z.object({ id: objectIdSchema });
