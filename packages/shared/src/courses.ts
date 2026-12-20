import { z } from 'zod';
import { emptyAsUndefined, objectIdSchema, optionalTextSchema, textSchema } from './common.js';
import { paginationQuerySchema } from './pagination.js';

// Courses and their study material.
//
// A course is a board, a class and a subject. Its name is built from the three, so
// "CBSE", "10" and "Mathematics" make "CBSE-10-Mathematics".

// The boards the course form suggests. The teacher can type another one.
export const SUGGESTED_BOARDS = ['CBSE', 'ICSE', 'PSEB'] as const;

export const CLASS_LEVELS = [
  '1',
  '2',
  '3',
  '4',
  '5',
  '6',
  '7',
  '8',
  '9',
  '10',
  '11',
  '12',
] as const;
export const classLevelSchema = z.enum(CLASS_LEVELS, 'Choose a class from 1 to 12.');
export type ClassLevel = z.infer<typeof classLevelSchema>;

export const COURSE_STATUSES = ['active', 'archived'] as const;
export const courseStatusSchema = z.enum(COURSE_STATUSES);
export type CourseStatus = z.infer<typeof courseStatusSchema>;

// Runs of spaces become one space, so "Social  Science" and "Social Science" are one name.
const tidy = (value: string): string => value.trim().replace(/\s+/g, ' ');

// The name joins its three parts with hyphens, so the parts themselves may not hold one:
// otherwise two different courses could end up with the same name.
const NAME_PART = /^[\p{L}\p{N} .&()+']+$/u;
const PART_MESSAGE = 'Use letters, numbers and spaces only (no hyphens).';

export const boardSchema = z
  .string()
  .transform(tidy)
  .pipe(
    z
      .string()
      .min(2, 'Enter the board, such as CBSE.')
      .max(20, 'Use at most 20 characters.')
      .regex(NAME_PART, PART_MESSAGE),
  );

export const subjectSchema = z
  .string()
  .transform(tidy)
  .pipe(
    z
      .string()
      .min(2, 'Enter the subject, such as Mathematics.')
      .max(40, 'Use at most 40 characters.')
      .regex(NAME_PART, PART_MESSAGE),
  );

// "CBSE-10-Mathematics". The form shows this while the teacher types, and the server
// builds it again from the saved parts.
export function buildCourseName(board: string, classLevel: string, subject: string): string {
  return `${tidy(board)}-${classLevel}-${tidy(subject)}`;
}

// What uniqueness is checked on: the name in lowercase, so "cbse-10-maths" and
// "CBSE-10-Maths" count as the same course.
export function courseNameKey(name: string): string {
  return name.toLowerCase();
}

export const MAX_COURSE_BRANCHES = 50;

// POST /admin/courses and PATCH /admin/courses/:id (editing sends the whole form again)
export const courseInputSchema = z.object({
  board: boardSchema,
  classLevel: classLevelSchema,
  subject: subjectSchema,
  description: optionalTextSchema(500),
  // The branches where the course is taught.
  branchIds: z
    .array(objectIdSchema)
    .max(MAX_COURSE_BRANCHES, `Choose at most ${MAX_COURSE_BRANCHES} branches.`)
    .transform((ids) => [...new Set(ids)])
    .default([]),
});
export type CourseInput = z.infer<typeof courseInputSchema>;
export type CourseFormValues = z.input<typeof courseInputSchema>;

// A course as the admin sees it.
export const adminCourseSchema = z.object({
  id: z.string(),
  name: z.string(),
  board: z.string(),
  classLevel: z.string(),
  subject: z.string(),
  description: z.string(),
  branches: z.array(
    z.object({ id: z.string(), name: z.string(), city: z.string(), isActive: z.boolean() }),
  ),
  status: courseStatusSchema,
  // How many study material items the course has.
  materialCount: z.number(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AdminCourse = z.infer<typeof adminCourseSchema>;

// GET /admin/courses?q=&status=&branchId=&board=&classLevel=&page=
export const adminCourseListQuerySchema = paginationQuerySchema.extend({
  q: emptyAsUndefined(z.string().trim().max(80)),
  status: emptyAsUndefined(courseStatusSchema),
  branchId: emptyAsUndefined(objectIdSchema),
  board: emptyAsUndefined(z.string().trim().max(20)),
  classLevel: emptyAsUndefined(z.string().trim().max(20)),
});
export type AdminCourseListQuery = z.infer<typeof adminCourseListQuerySchema>;

export const courseIdParamsSchema = z.object({ id: objectIdSchema });

// ---------- Study material ----------

export const MAX_MATERIAL_IMAGES = 10;
export const MAX_MATERIAL_LINKS = 10;
export const MATERIAL_IMAGE_MAX_MB = 5;

export const materialLinkSchema = z.object({
  label: textSchema('a name for the link', 1, 80),
  // Only web links. A "javascript:" or "data:" address in a link would run code or hide
  // content when a student clicks it, so anything but http and https is refused.
  url: z
    .string()
    .trim()
    .max(500, 'Use at most 500 characters.')
    .pipe(
      z.url({
        protocol: /^https?$/,
        error: 'Enter a full web address that starts with https:// or http://.',
      }),
    ),
});
export type MaterialLink = z.infer<typeof materialLinkSchema>;

// POST /admin/courses/:id/materials and PATCH /admin/materials/:id.
// Photos are not part of this: they are uploaded to the saved item on their own.
export const materialInputSchema = z.object({
  title: textSchema('a title', 2, 120),
  // Plain text. Line breaks are kept and web addresses become links when it is shown.
  description: optionalTextSchema(5000),
  links: z
    .array(materialLinkSchema)
    .max(MAX_MATERIAL_LINKS, `Add at most ${MAX_MATERIAL_LINKS} links.`)
    .default([]),
  // Pinned items stay at the top of the course's list.
  pinned: z.boolean().default(false),
  // When adding: also put a notification in the inbox of each student in the course.
  // It is ignored when an item is edited.
  notifyStudents: z.boolean().default(false),
});
export type MaterialInput = z.infer<typeof materialInputSchema>;
export type MaterialFormValues = z.input<typeof materialInputSchema>;

export const materialImageSchema = z.object({
  // The file's name in storage, e.g. "3f6c...e1.webp".
  key: z.string(),
  // Where to fetch it, under /api/v1. The request must carry the login.
  url: z.string(),
  width: z.number(),
  height: z.number(),
});
export type MaterialImage = z.infer<typeof materialImageSchema>;

export const materialSchema = z.object({
  id: z.string(),
  courseId: z.string(),
  title: z.string(),
  description: z.string(),
  links: z.array(z.object({ label: z.string(), url: z.string() })),
  images: z.array(materialImageSchema),
  pinned: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Material = z.infer<typeof materialSchema>;

// GET /admin/courses/:id/materials?page=
export const materialListQuerySchema = paginationQuerySchema;
export type MaterialListQuery = z.infer<typeof materialListQuerySchema>;

export const materialIdParamsSchema = z.object({ id: objectIdSchema });

// A stored image's file name: a random id and ".webp".
const imageFileName = z.string().regex(/^[A-Za-z0-9_-]{10,60}\.webp$/);

// DELETE /admin/materials/:id/images/:key
export const materialImageParamsSchema = z.object({ id: objectIdSchema, key: imageFileName });

// GET /files/materials/:materialId/:key
export const materialFileParamsSchema = z.object({
  materialId: objectIdSchema,
  key: imageFileName,
});
