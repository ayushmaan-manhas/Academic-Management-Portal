import { z } from 'zod';
import { blockedDateSchema, weeklyHoursSchema } from './appointments.js';
import {
  emailSchema,
  emptyAsUndefined,
  mobileSchema,
  objectIdSchema,
  optionalTextSchema,
  phoneSchema,
  textSchema,
} from './common.js';
import { paginationQuerySchema } from './pagination.js';

// The radius choices of "near me", in kilometres. 30 km is the default and the most allowed.
export const RADIUS_CHOICES_KM = [5, 10, 20, 30] as const;
export const MAX_RADIUS_KM = 30;
export const MAX_BRANCH_PHOTOS = 8;

// A point on the map. Clients always use named fields, so latitude and longitude
// cannot be swapped by accident. Only the server turns it into GeoJSON's [lng, lat].
export const latLngSchema = z
  .object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  })
  // A rough box around India. It catches a pin left at 0,0 and swapped coordinates.
  .refine((point) => point.lat >= 6 && point.lat <= 38 && point.lng >= 68 && point.lng <= 98, {
    message: 'This point is outside India. Move the pin to the branch.',
  });
export type LatLng = z.infer<typeof latLngSchema>;

export const addressSchema = z.object({
  line1: textSchema('the building and street', 1, 120),
  area: textSchema('the area or sector', 1, 60),
  city: textSchema('the city', 1, 60),
  state: textSchema('the state', 1, 60),
  pincode: z
    .string()
    .trim()
    .regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code.'),
});
export type Address = z.infer<typeof addressSchema>;

// What the admin fills in to create a branch.
export const branchInputSchema = z.object({
  name: textSchema('the branch name', 2, 80),
  description: optionalTextSchema(1000),
  headTeacherName: optionalTextSchema(80),
  timingsText: optionalTextSchema(200),
  address: addressSchema,
  location: latLngSchema,
  phone: phoneSchema,
  whatsapp: emptyAsUndefined(mobileSchema),
  email: emptyAsUndefined(emailSchema),
  isActive: z.boolean().default(true),
});
export type BranchInput = z.infer<typeof branchInputSchema>;
// The same shape before parsing, which is what a form holds.
export type BranchFormValues = z.input<typeof branchInputSchema>;

// Editing sends the whole form again, so the update has the same shape.
export const branchUpdateSchema = branchInputSchema;

export const branchPhotoSchema = z.object({
  key: z.string(),
  url: z.string(),
  width: z.number(),
  height: z.number(),
});
export type BranchPhoto = z.infer<typeof branchPhotoSchema>;

// A branch as visitors see it.
export const publicBranchSchema = z.object({
  id: z.string(),
  slug: z.string(),
  name: z.string(),
  description: z.string(),
  headTeacherName: z.string(),
  timingsText: z.string(),
  address: addressSchema,
  location: z.object({ lat: z.number(), lng: z.number() }),
  phone: z.string(),
  whatsapp: z.string().nullable(),
  email: z.string().nullable(),
  photos: z.array(branchPhotoSchema),
  // Only on "near me" results: the straight-line distance from the search point.
  distanceKm: z.number().optional(),
});
export type PublicBranch = z.infer<typeof publicBranchSchema>;

// A course as the public pages list it. Courses arrive in Phase 5.
export const courseSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  board: z.string(),
  classLevel: z.string(),
  subject: z.string(),
  branches: z.array(
    z.object({ id: z.string(), slug: z.string(), name: z.string(), city: z.string() }),
  ),
});
export type CourseSummary = z.infer<typeof courseSummarySchema>;

export const branchDetailSchema = publicBranchSchema.extend({
  courses: z.array(courseSummarySchema),
});
export type BranchDetail = z.infer<typeof branchDetailSchema>;

// A branch as the admin sees it.
export const adminBranchSchema = publicBranchSchema.extend({
  isActive: z.boolean(),
  // When the teacher takes meetings here. Set on its own screen, not with the form.
  appointmentHours: z.object({
    weekly: z.array(weeklyHoursSchema),
    blockedDates: z.array(blockedDateSchema),
  }),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type AdminBranch = z.infer<typeof adminBranchSchema>;

// GET /branches?city=&page=
export const branchListQuerySchema = paginationQuerySchema.extend({
  city: emptyAsUndefined(z.string().trim().max(60)),
});
export type BranchListQuery = z.infer<typeof branchListQuerySchema>;

// GET /branches/nearby?lat=&lng=&radiusKm=
export const nearbyQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusKm: z.coerce.number().min(1).max(MAX_RADIUS_KM).default(MAX_RADIUS_KM),
});
export type NearbyQuery = z.infer<typeof nearbyQuerySchema>;

// GET /branches/cities
export const branchCitySchema = z.object({ city: z.string(), count: z.number() });
export type BranchCity = z.infer<typeof branchCitySchema>;

// GET /admin/branches?q=&city=&page=
export const adminBranchListQuerySchema = paginationQuerySchema.extend({
  q: emptyAsUndefined(z.string().trim().max(80)),
  city: emptyAsUndefined(z.string().trim().max(60)),
});
export type AdminBranchListQuery = z.infer<typeof adminBranchListQuerySchema>;

export const branchIdParamsSchema = z.object({ id: objectIdSchema });
export const branchSlugParamsSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9-]{1,120}$/),
});
export const branchPhotoParamsSchema = z.object({
  id: objectIdSchema,
  // The file name part of a photo's key, e.g. "k3j9...x1.webp".
  key: z.string().regex(/^[A-Za-z0-9_-]{10,60}\.webp$/),
});

// GET /geocode?q=
export const geocodeQuerySchema = z.object({
  q: z.string().trim().min(3, 'Type at least 3 characters.').max(120),
});
export const geocodeResultSchema = z.object({
  label: z.string(),
  lat: z.number(),
  lng: z.number(),
});
export type GeocodeResult = z.infer<typeof geocodeResultSchema>;

// GET /public/stats
export const publicStatsSchema = z.object({
  branches: z.number(),
  cities: z.number(),
  students: z.number(),
  courses: z.number(),
});
export type PublicStats = z.infer<typeof publicStatsSchema>;

// GET /courses/explore?board=&classLevel=
export const coursesExploreQuerySchema = z.object({
  board: emptyAsUndefined(z.string().trim().max(40)),
  classLevel: emptyAsUndefined(z.string().trim().max(20)),
});
export type CoursesExploreQuery = z.infer<typeof coursesExploreQuerySchema>;
