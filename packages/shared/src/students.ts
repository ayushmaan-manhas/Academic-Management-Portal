import { z } from 'zod';
import { newPasswordSchema, usernameSchema, userStatusSchema } from './auth.js';
import { addressSchema } from './branches.js';
import {
  emailSchema,
  emptyAsUndefined,
  mobileSchema,
  objectIdSchema,
  optionalTextSchema,
  textSchema,
} from './common.js';
import { boardSchema, classLevelSchema } from './courses.js';
import { paginationQuerySchema } from './pagination.js';

// Students: registration, approval, the admin's student records, enrollment in courses,
// and what a student sees of their own record.

export const PARENT_RELATIONS = ['mother', 'father', 'guardian'] as const;
export const parentRelationSchema = z.enum(PARENT_RELATIONS, 'Choose who this is.');
export type ParentRelation = z.infer<typeof parentRelationSchema>;

export const PARENT_RELATION_LABELS: Record<ParentRelation, string> = {
  mother: 'Mother',
  father: 'Father',
  guardian: 'Guardian',
};

// A student is between these ages. It catches a typing slip such as this year's date.
export const STUDENT_MIN_AGE = 3;
export const STUDENT_MAX_AGE = 30;

// "2026-12-07" for a moment, in India's time (always 5 h 30 min ahead of UTC).
function istDate(now: Date): string {
  return new Date(now.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

// Whole years between a date of birth and today, both as "YYYY-MM-DD".
export function ageOn(dateOfBirth: string, today: string): number {
  const years = Number(today.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  // Before this year's birthday the last year is not complete yet.
  return today.slice(5) < dateOfBirth.slice(5) ? years - 1 : years;
}

// A date of birth as "YYYY-MM-DD".
export const dateOfBirthSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Choose the date of birth.')
  .refine(
    (value) => {
      // "2026-02-31" has the right shape but is not a day.
      const date = new Date(`${value}T00:00:00Z`);
      return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
    },
    { message: 'Choose the date of birth.' },
  )
  .refine(
    (value) => {
      const age = ageOn(value, istDate(new Date()));
      return age >= STUDENT_MIN_AGE && age <= STUDENT_MAX_AGE;
    },
    { message: `Check the year: a student is between ${STUDENT_MIN_AGE} and ${STUDENT_MAX_AGE}.` },
  );

export const parentSchema = z.object({
  name: textSchema('the parent’s or guardian’s name', 2, 80),
  relation: parentRelationSchema,
  phone: mobileSchema,
  email: emptyAsUndefined(emailSchema),
});
export type ParentInput = z.infer<typeof parentSchema>;

// What describes a student, whoever types it: the family when registering, or the admin.
const studentDetailsShape = {
  name: textSchema('the student’s full name', 2, 80),
  dateOfBirth: dateOfBirthSchema,
  school: textSchema('the school’s name', 2, 120),
  board: boardSchema,
  classLevel: classLevelSchema,
  // Subjects the family is interested in, in their own words.
  subjects: optionalTextSchema(200),
  // The student's own phone and email. Both may be left empty.
  phone: emptyAsUndefined(mobileSchema),
  email: emptyAsUndefined(emailSchema),
  parent: parentSchema,
  address: addressSchema,
  // The branch the student attends.
  branchId: objectIdSchema,
};

// ---------- Registration (public) ----------

// POST /registrations
export const registrationInputSchema = z
  .object({
    ...studentDetailsShape,
    username: usernameSchema,
    password: newPasswordSchema,
    consent: z.literal(true, 'Tick the box to agree before you register.'),
    // A "honeypot": a field people never see. See contactFormSchema.
    website: z.string().max(200).optional(),
  })
  // The academy answers a registration by email, and a forgotten password is reset by
  // email, so there must be one address to write to.
  .refine((value) => Boolean(value.email ?? value.parent.email), {
    path: ['parent', 'email'],
    message: 'Enter an email address for the parent or the student, so we can reach you.',
  });
export type RegistrationInput = z.infer<typeof registrationInputSchema>;
export type RegistrationFormValues = z.input<typeof registrationInputSchema>;

// GET /registrations/username-available?username=
export const usernameAvailableQuerySchema = z.object({ username: usernameSchema });
export const usernameAvailableSchema = z.object({ available: z.boolean() });
export type UsernameAvailable = z.infer<typeof usernameAvailableSchema>;

// ---------- Enrollment ----------

export const MAX_ENROLLMENTS = 20;
// ₹1,00,000 a month, in paise. Far above any real fee; it catches a slip of the keyboard.
export const MAX_MONTHLY_FEE = 1_00_00_000;

export const enrollmentInputSchema = z.object({
  courseId: objectIdSchema,
  // In paise: 150000 is ₹1,500.00.
  monthlyFee: z
    .number('Enter the monthly fee.')
    .int('Enter the monthly fee.')
    .min(0, 'The fee cannot be less than ₹0.')
    .max(MAX_MONTHLY_FEE, 'The fee can be at most ₹1,00,000 a month.'),
});

const enrollmentListSchema = z
  .array(enrollmentInputSchema)
  .max(MAX_ENROLLMENTS, `A student can have at most ${MAX_ENROLLMENTS} courses.`)
  .refine((list) => new Set(list.map((item) => item.courseId)).size === list.length, {
    message: 'The same course is listed twice.',
  });

// PUT /admin/students/:id/enrollments: the student's courses as they should be from now on.
// A course left out of the list is ended; its history is kept.
export const enrollmentsInputSchema = z.object({ enrollments: enrollmentListSchema });
export type EnrollmentsInput = z.infer<typeof enrollmentsInputSchema>;
export type EnrollmentsFormValues = z.input<typeof enrollmentsInputSchema>;

export const enrollmentSchema = z.object({
  id: z.string(),
  courseId: z.string(),
  courseName: z.string(),
  // In paise.
  monthlyFee: z.number(),
  // Calendar days in India: "2026-12-07".
  startDate: z.string(),
  endDate: z.string().nullable(),
  isActive: z.boolean(),
});
export type Enrollment = z.infer<typeof enrollmentSchema>;

// ---------- The admin's side ----------

// POST /admin/registrations/:id/approve. Courses and fees can be given in the same step.
export const approveRegistrationSchema = z.object({
  enrollments: enrollmentListSchema.default([]),
});
export type ApproveRegistrationInput = z.infer<typeof approveRegistrationSchema>;

// POST /admin/registrations/:id/reject
export const rejectRegistrationSchema = z.object({
  // The family reads this in their email.
  reason: textSchema('a reason', 5, 300),
});
export type RejectRegistrationInput = z.infer<typeof rejectRegistrationSchema>;

// POST /admin/students: the admin adds a student, who can sign in straight away with a
// temporary password.
export const adminStudentCreateSchema = z.object({
  ...studentDetailsShape,
  username: usernameSchema,
  // Also send the username and temporary password to the student's and parent's email.
  emailPassword: z.boolean().default(false),
});
export type AdminStudentCreateInput = z.infer<typeof adminStudentCreateSchema>;
export type AdminStudentCreateFormValues = z.input<typeof adminStudentCreateSchema>;

// PATCH /admin/students/:id (editing sends the whole form again). The username stays.
export const adminStudentUpdateSchema = z.object(studentDetailsShape);
export type AdminStudentUpdateInput = z.infer<typeof adminStudentUpdateSchema>;
export type AdminStudentUpdateFormValues = z.input<typeof adminStudentUpdateSchema>;

// POST /admin/students/:id/reset-password
export const adminResetPasswordSchema = z.object({
  emailPassword: z.boolean().default(false),
});
export type AdminResetPasswordInput = z.infer<typeof adminResetPasswordSchema>;

export const studentPhotoSchema = z.object({
  // Where to fetch it, under /api/v1. The request must carry the login.
  url: z.string(),
  width: z.number(),
  height: z.number(),
});
export type StudentPhoto = z.infer<typeof studentPhotoSchema>;

const studentRecordShape = {
  id: z.string(),
  username: z.string(),
  name: z.string(),
  status: userStatusSchema,
  // "SS-2026-0001". Given when the student is approved or added by the admin.
  admissionNo: z.string().nullable(),
  branch: z.object({ id: z.string(), name: z.string(), city: z.string() }),
  board: z.string(),
  classLevel: z.string(),
  school: z.string(),
  dateOfBirth: z.string(),
  subjects: z.string(),
  phone: z.string().nullable(),
  email: z.string().nullable(),
  parent: z.object({
    name: z.string(),
    relation: parentRelationSchema,
    phone: z.string(),
    email: z.string().nullable(),
  }),
  address: addressSchema,
  photo: studentPhotoSchema.nullable(),
};

// A student as the admin sees them.
export const adminStudentSchema = z.object({
  ...studentRecordShape,
  // Current and past courses, the current ones first.
  enrollments: z.array(enrollmentSchema),
  // The sum of the current courses' fees, in paise.
  monthlyTotal: z.number(),
  rejectReason: z.string().nullable(),
  mustChangePassword: z.boolean(),
  registeredAt: z.string(),
  approvedAt: z.string().nullable(),
  lastLoginAt: z.string().nullable(),
});
export type AdminStudent = z.infer<typeof adminStudentSchema>;

// One row of the admin's lists (students, and registrations waiting).
export const adminStudentRowSchema = z.object({
  id: z.string(),
  username: z.string(),
  name: z.string(),
  status: userStatusSchema,
  admissionNo: z.string().nullable(),
  branch: z.object({ id: z.string(), name: z.string(), city: z.string() }),
  board: z.string(),
  classLevel: z.string(),
  parent: z.object({ name: z.string(), phone: z.string() }),
  // How many courses the student is in now, and what they add up to each month (paise).
  courseCount: z.number(),
  monthlyTotal: z.number(),
  registeredAt: z.string(),
});
export type AdminStudentRow = z.infer<typeof adminStudentRowSchema>;

// What adding a student, or resetting a password, hands back. The temporary password
// is shown this once: only its hash is stored.
export const temporaryPasswordSchema = z.object({
  temporaryPassword: z.string(),
  // The addresses it was also emailed to, when that was asked for.
  emailedTo: z.array(z.string()),
});
export type TemporaryPassword = z.infer<typeof temporaryPasswordSchema>;

export const createdStudentSchema = temporaryPasswordSchema.extend({
  student: adminStudentSchema,
});
export type CreatedStudent = z.infer<typeof createdStudentSchema>;

// The statuses of students who have been let in. The other two belong to registrations.
export const STUDENT_LIST_STATUSES = ['active', 'disabled'] as const;
export const REGISTRATION_STATUSES = ['pending', 'rejected'] as const;

// GET /admin/students?q=&status=&branchId=&courseId=&board=&classLevel=&page=
export const adminStudentListQuerySchema = paginationQuerySchema.extend({
  // Matches the name, the username, the admission number and the parent's phone.
  q: emptyAsUndefined(z.string().trim().max(80)),
  status: emptyAsUndefined(z.enum(STUDENT_LIST_STATUSES)),
  branchId: emptyAsUndefined(objectIdSchema),
  courseId: emptyAsUndefined(objectIdSchema),
  board: emptyAsUndefined(z.string().trim().max(20)),
  classLevel: emptyAsUndefined(z.string().trim().max(20)),
});
export type AdminStudentListQuery = z.infer<typeof adminStudentListQuerySchema>;

// GET /admin/registrations?status=&page=
export const registrationListQuerySchema = paginationQuerySchema.extend({
  status: z.enum(REGISTRATION_STATUSES).default('pending'),
});
export type RegistrationListQuery = z.infer<typeof registrationListQuerySchema>;

// GET /admin/registrations/count
export const registrationCountSchema = z.object({ pending: z.number() });
export type RegistrationCount = z.infer<typeof registrationCountSchema>;

export const studentIdParamsSchema = z.object({ id: objectIdSchema });

// ---------- The student's own side ----------

// GET /me/profile
export const myProfileSchema = z.object({
  ...studentRecordShape,
  // The courses the student is in now.
  enrollments: z.array(enrollmentSchema),
  monthlyTotal: z.number(),
});
export type MyProfile = z.infer<typeof myProfileSchema>;

// PATCH /me/profile: the contact details a student (or parent) may change themselves.
// The name, class, branch and courses are the academy's to change.
export const myProfileUpdateSchema = z.object({
  phone: emptyAsUndefined(mobileSchema),
  email: emptyAsUndefined(emailSchema),
  address: addressSchema,
  parent: z.object({
    phone: mobileSchema,
    email: emptyAsUndefined(emailSchema),
  }),
});
export type MyProfileUpdateInput = z.infer<typeof myProfileUpdateSchema>;
export type MyProfileUpdateFormValues = z.input<typeof myProfileUpdateSchema>;

// GET /me/courses: one of the student's current courses.
export const myCourseSchema = z.object({
  id: z.string(),
  name: z.string(),
  board: z.string(),
  classLevel: z.string(),
  subject: z.string(),
  // In paise.
  monthlyFee: z.number(),
  materialCount: z.number(),
  // When the newest study material was posted, or null when there is none.
  latestMaterialAt: z.string().nullable(),
});
export type MyCourse = z.infer<typeof myCourseSchema>;

export const STUDENT_PHOTO_MAX_MB = 5;

// GET /files/students/:id/photo
export const studentFileParamsSchema = z.object({ id: objectIdSchema });
