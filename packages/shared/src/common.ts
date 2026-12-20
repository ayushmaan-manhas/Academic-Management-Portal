import { z } from 'zod';

// Small building blocks used by several schemas.

// A MongoDB document id, as text.
export const objectIdSchema = z.string().regex(/^[a-f0-9]{24}$/, 'This id is not valid.');

// Trimmed text with a length range. `label` names the field in the messages.
export function textSchema(label: string, min: number, max: number) {
  return z
    .string()
    .trim()
    .min(min, min === 1 ? `Enter ${label}.` : `Use at least ${min} characters.`)
    .max(max, `Use at most ${max} characters.`);
}

// Trimmed text that may be left empty. Forms send '' for an empty field.
export function optionalTextSchema(max: number) {
  return z.string().trim().max(max, `Use at most ${max} characters.`).default('');
}

// An Indian phone number, stored as digits only.
// A mobile number is 10 digits starting with 6 to 9, and a leading "+91" is dropped.
// A number typed with a leading 0 keeps it, which covers landlines with their STD code
// (0172 2700000 is stored as 01722700000) and still dials correctly for a mobile.
export const phoneSchema = z
  .string()
  .trim()
  .transform((value) => {
    const digits = value.replace(/\D/g, '');
    return digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
  })
  .pipe(
    z
      .string()
      .regex(
        /^([6-9]\d{9}|0\d{9,10})$/,
        'Enter a 10-digit mobile number, or a landline with its STD code.',
      ),
  );

// A mobile number only, for WhatsApp.
export const mobileSchema = phoneSchema.pipe(
  z.string().regex(/^[6-9]\d{9}$/, 'Enter a 10-digit mobile number.'),
);

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Enter an email address, like name@example.com.'));

// Lets an optional form field arrive as '' and be treated as "not given".
export function emptyAsUndefined<T extends z.ZodType>(schema: T) {
  return z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    schema.optional(),
  );
}
