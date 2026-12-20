import type { QueryFilter } from 'mongoose';
import {
  hoursOverlap,
  MAX_BRANCH_PHOTOS,
  WEEKDAY_NAMES,
  type AdminBranch,
  type AdminBranchListQuery,
  type AppointmentHours,
  type BranchCity,
  type BranchDetail,
  type BranchInput,
  type BranchListQuery,
  type NearbyQuery,
  type PublicBranch,
} from '@study-shack/shared';
import type { PageMeta } from '../../lib/api-response.js';
import { AppError } from '../../lib/app-error.js';
import { formatTimeOfDay } from '../../lib/dates.js';
import { deletePublicFile, publicFileUrl, savePublicFile } from '../../lib/files.js';
import { processImage } from '../../lib/images.js';
import { withTransaction } from '../../lib/with-transaction.js';
import { AppointmentModel } from '../appointments/appointment.model.js';
import { recordAudit } from '../audit/audit.service.js';
import { listCoursesAtBranch, removeBranchFromCourses } from '../courses/course.service.js';
import { resetStatsCache } from '../public/public.service.js';
import { StudentModel } from '../students/student.model.js';
import { BranchModel, type Branch } from './branch.model.js';

// Who is making an admin change, for the audit log.
export interface Actor {
  id: string;
  ip: string | null;
}

// A branch read with .lean(), which also carries its id.
type StoredBranch = Branch & { _id: unknown };

const notFound = (): AppError =>
  new AppError(404, 'BRANCH_NOT_FOUND', 'This branch was not found.');

export function toPublicBranch(branch: StoredBranch, distanceMeters?: number): PublicBranch {
  // GeoJSON order is [longitude, latitude]. This is the one place it is unpacked.
  const [lng, lat] = branch.location.coordinates;
  return {
    id: String(branch._id),
    slug: branch.slug,
    name: branch.name,
    description: branch.description,
    headTeacherName: branch.headTeacherName,
    timingsText: branch.timingsText,
    address: {
      line1: branch.address.line1,
      area: branch.address.area,
      city: branch.address.city,
      state: branch.address.state,
      pincode: branch.address.pincode,
    },
    location: { lat, lng },
    phone: branch.phone,
    whatsapp: branch.whatsapp ?? null,
    email: branch.email ?? null,
    photos: branch.photos.map((photo) => ({
      key: photo.key,
      url: publicFileUrl(photo.key),
      width: photo.width,
      height: photo.height,
    })),
    ...(distanceMeters === undefined
      ? {}
      : { distanceKm: Math.round((distanceMeters / 1000) * 10) / 10 }),
  };
}

function toAdminBranch(branch: StoredBranch): AdminBranch {
  return {
    ...toPublicBranch(branch),
    isActive: branch.isActive,
    appointmentHours: {
      weekly: (branch.appointmentHours?.weekly ?? []).map((entry) => ({
        weekday: entry.weekday,
        start: entry.start,
        end: entry.end,
      })),
      blockedDates: (branch.appointmentHours?.blockedDates ?? []).map((entry) => ({
        date: entry.date,
        reason: entry.reason,
      })),
    },
    createdAt: branch.createdAt.toISOString(),
    updatedAt: branch.updatedAt.toISOString(),
  };
}

// ---------- Public ----------

export async function listPublicBranches(
  query: BranchListQuery,
): Promise<{ items: PublicBranch[]; meta: PageMeta }> {
  const filter: QueryFilter<Branch> = { isActive: true };
  if (query.city) filter.cityKey = query.city.toLowerCase();

  const [branches, total] = await Promise.all([
    BranchModel.find(filter)
      .sort({ cityKey: 1, name: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    BranchModel.countDocuments(filter),
  ]);
  return {
    items: branches.map((branch) => toPublicBranch(branch)),
    meta: { page: query.page, limit: query.limit, total },
  };
}

// The cities that have at least one active branch, for the "in my city" dropdown.
export async function listBranchCities(): Promise<BranchCity[]> {
  const groups = await BranchModel.aggregate<{ _id: string; city: string; count: number }>([
    { $match: { isActive: true } },
    { $group: { _id: '$cityKey', city: { $first: '$address.city' }, count: { $sum: 1 } } },
    { $sort: { city: 1 } },
  ]);
  return groups.map((group) => ({ city: group.city, count: group.count }));
}

// Active branches within `radiusKm` of a point, nearest first.
export async function findNearbyBranches(query: NearbyQuery): Promise<PublicBranch[]> {
  const branches = await BranchModel.aggregate<StoredBranch & { distanceMeters: number }>([
    {
      // $geoNear must be the first stage. It measures the distance from `near` to every
      // branch along the earth's surface, drops those beyond maxDistance (in metres),
      // and returns the rest nearest first.
      $geoNear: {
        near: { type: 'Point', coordinates: [query.lng, query.lat] },
        distanceField: 'distanceMeters',
        maxDistance: query.radiusKm * 1000,
        spherical: true,
        query: { isActive: true },
      },
    },
    { $limit: 100 },
  ]);
  return branches.map((branch) => toPublicBranch(branch, branch.distanceMeters));
}

export async function getPublicBranch(slug: string): Promise<BranchDetail> {
  const branch = await BranchModel.findOne({ slug, isActive: true }).lean();
  if (!branch) throw notFound();
  return { ...toPublicBranch(branch), courses: await listCoursesAtBranch(String(branch._id)) };
}

// ---------- Admin ----------

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function listAdminBranches(
  query: AdminBranchListQuery,
): Promise<{ items: AdminBranch[]; meta: PageMeta }> {
  const filter: QueryFilter<Branch> = {};
  if (query.city) filter.cityKey = query.city.toLowerCase();
  if (query.q) {
    const pattern = new RegExp(escapeRegex(query.q), 'i');
    filter.$or = [{ name: pattern }, { 'address.area': pattern }, { 'address.city': pattern }];
  }

  const [branches, total] = await Promise.all([
    BranchModel.find(filter)
      .sort({ cityKey: 1, name: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    BranchModel.countDocuments(filter),
  ]);
  return {
    items: branches.map(toAdminBranch),
    meta: { page: query.page, limit: query.limit, total },
  };
}

export async function getAdminBranch(id: string): Promise<AdminBranch> {
  const branch = await BranchModel.findById(id).lean();
  if (!branch) throw notFound();
  return toAdminBranch(branch);
}

// "Sector 17" in Chandigarh becomes "sector-17-chandigarh".
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

async function uniqueSlug(name: string, city: string): Promise<string> {
  const nameSlug = slugify(name);
  const citySlug = slugify(city);
  const base = (nameSlug.includes(citySlug) ? nameSlug : `${nameSlug}-${citySlug}`) || 'branch';
  for (let attempt = 1; attempt <= 50; attempt += 1) {
    const candidate = attempt === 1 ? base : `${base}-${attempt}`;
    if (!(await BranchModel.exists({ slug: candidate }))) return candidate;
  }
  throw new AppError(
    409,
    'BRANCH_SLUG_TAKEN',
    'Too many branches share this name. Change it a little.',
  );
}

// The fields a create and an update both write.
function fieldsFrom(input: BranchInput) {
  return {
    name: input.name,
    description: input.description,
    headTeacherName: input.headTeacherName,
    timingsText: input.timingsText,
    address: input.address,
    cityKey: input.address.city.toLowerCase(),
    // GeoJSON order is [longitude, latitude]. This is the one place it is packed.
    location: { type: 'Point' as const, coordinates: [input.location.lng, input.location.lat] },
    phone: input.phone,
    whatsapp: input.whatsapp ?? null,
    email: input.email ?? null,
    isActive: input.isActive,
  };
}

export async function createBranch(input: BranchInput, actor: Actor): Promise<AdminBranch> {
  const slug = await uniqueSlug(input.name, input.address.city);
  const branch = await withTransaction(async (session) => {
    const [created] = await BranchModel.create([{ ...fieldsFrom(input), slug }], { session });
    if (!created) throw new Error('The branch was not created.');
    await recordAudit(
      {
        actorId: actor.id,
        action: 'branch.created',
        entity: 'branch',
        entityId: created.id,
        summary: `Added the branch "${created.name}" in ${created.address.city}.`,
        ip: actor.ip,
      },
      session,
    );
    return created.toObject();
  });
  resetStatsCache();
  return toAdminBranch(branch);
}

export async function updateBranch(
  id: string,
  input: BranchInput,
  actor: Actor,
): Promise<AdminBranch> {
  const branch = await withTransaction(async (session) => {
    const updated = await BranchModel.findByIdAndUpdate(
      id,
      { $set: fieldsFrom(input) },
      { returnDocument: 'after', session, runValidators: true },
    ).lean();
    if (!updated) throw notFound();
    await recordAudit(
      {
        actorId: actor.id,
        action: 'branch.updated',
        entity: 'branch',
        entityId: id,
        summary: `Edited the branch "${updated.name}".`,
        ip: actor.ip,
      },
      session,
    );
    return updated;
  });
  resetStatsCache();
  return toAdminBranch(branch);
}

export async function deleteBranch(id: string, actor: Actor): Promise<void> {
  // People are expecting to meet the teacher here. They must be told first.
  const upcoming = await AppointmentModel.countDocuments({ branchId: id, isActive: true });
  if (upcoming > 0) {
    throw new AppError(
      409,
      'BRANCH_HAS_APPOINTMENTS',
      upcoming === 1
        ? 'This branch has an appointment that is still open. Cancel or finish it first.'
        : `This branch has ${upcoming} appointments that are still open. Cancel or finish them first.`,
    );
  }

  // Every student belongs to a branch. Their records must not be left pointing at nothing.
  const students = await StudentModel.countDocuments({ branchId: id });
  if (students > 0) {
    throw new AppError(
      409,
      'BRANCH_HAS_STUDENTS',
      students === 1
        ? 'One student, or registration, belongs to this branch. Move them to another branch first, or hide the branch instead.'
        : `${students} students and registrations belong to this branch. Move them to another branch first, or hide the branch instead.`,
    );
  }

  const branch = await withTransaction(async (session) => {
    const removed = await BranchModel.findByIdAndDelete(id, { session }).lean();
    if (!removed) throw notFound();
    // Courses taught here simply stop listing this branch.
    await removeBranchFromCourses(id, session);
    await recordAudit(
      {
        actorId: actor.id,
        action: 'branch.deleted',
        entity: 'branch',
        entityId: id,
        summary: `Deleted the branch "${removed.name}" in ${removed.address.city}.`,
        ip: actor.ip,
      },
      session,
    );
    return removed;
  });
  // Files are not part of the database transaction, so they go only after it succeeds.
  await Promise.all(branch.photos.map((photo) => deletePublicFile(photo.key)));
  resetStatsCache();
}

export async function addBranchPhotos(
  id: string,
  files: Buffer[],
  actor: Actor,
): Promise<AdminBranch> {
  if (files.length === 0) {
    throw new AppError(400, 'NO_FILES', 'Choose at least one photo to upload.');
  }
  const existing = await BranchModel.findById(id, { photos: 1 }).lean();
  if (!existing) throw notFound();
  if (existing.photos.length + files.length > MAX_BRANCH_PHOTOS) {
    throw new AppError(
      400,
      'TOO_MANY_PHOTOS',
      `A branch can have at most ${MAX_BRANCH_PHOTOS} photos. Remove one first.`,
    );
  }

  // Check every file before saving any, so one bad file does not leave half an upload.
  const images = await Promise.all(files.map((file) => processImage(file)));
  const photos = await Promise.all(
    images.map(async (image) => ({
      key: await savePublicFile('branches', 'webp', image.data),
      width: image.width,
      height: image.height,
    })),
  );

  try {
    const branch = await withTransaction(async (session) => {
      const updated = await BranchModel.findByIdAndUpdate(
        id,
        { $push: { photos: { $each: photos } } },
        { returnDocument: 'after', session },
      ).lean();
      if (!updated) throw notFound();
      await recordAudit(
        {
          actorId: actor.id,
          action: 'branch.photos_added',
          entity: 'branch',
          entityId: id,
          summary: `Added ${photos.length === 1 ? 'a photo' : `${photos.length} photos`} to the branch "${updated.name}".`,
          ip: actor.ip,
        },
        session,
      );
      return updated;
    });
    return toAdminBranch(branch);
  } catch (error) {
    // The database did not take the photos, so do not leave their files behind.
    await Promise.all(photos.map((photo) => deletePublicFile(photo.key)));
    throw error;
  }
}

export async function removeBranchPhoto(
  id: string,
  fileName: string,
  actor: Actor,
): Promise<AdminBranch> {
  const key = `branches/${fileName}`;
  const branch = await withTransaction(async (session) => {
    const updated = await BranchModel.findOneAndUpdate(
      { _id: id, 'photos.key': key },
      { $pull: { photos: { key } } },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) throw new AppError(404, 'PHOTO_NOT_FOUND', 'This photo was not found.');
    await recordAudit(
      {
        actorId: actor.id,
        action: 'branch.photo_removed',
        entity: 'branch',
        entityId: id,
        summary: `Removed a photo from the branch "${updated.name}".`,
        ip: actor.ip,
      },
      session,
    );
    return updated;
  });
  await deletePublicFile(key);
  return toAdminBranch(branch);
}

// ---------- Appointment hours ----------

// Saves when the teacher takes meetings at this branch.
//
// One teacher runs every branch and cannot be in two places at once, so hours that
// overlap another branch's hours are refused, and the message says which branch.
export async function setAppointmentHours(
  id: string,
  input: AppointmentHours,
  actor: Actor,
): Promise<AdminBranch> {
  const weekly = [...input.weekly].sort(
    (a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start),
  );
  const blockedDates = [...input.blockedDates].sort((a, b) => a.date.localeCompare(b.date));

  const branch = await withTransaction(async (session) => {
    const others = await BranchModel.find(
      { _id: { $ne: id } },
      { name: 1, 'appointmentHours.weekly': 1 },
      { session },
    ).lean();

    const fields: Record<string, string[]> = {};
    const clashes: string[] = [];
    input.weekly.forEach((entry, index) => {
      for (const other of others) {
        const clash = (other.appointmentHours?.weekly ?? []).find((theirs) =>
          hoursOverlap(entry, theirs),
        );
        if (!clash) continue;
        const message = `This overlaps the hours at "${other.name}" on ${WEEKDAY_NAMES[entry.weekday] ?? 'that day'} (${formatTimeOfDay(clash.start)} to ${formatTimeOfDay(clash.end)}).`;
        fields[`weekly.${index}.start`] = [message];
        clashes.push(message);
        break;
      }
    });
    if (clashes[0]) {
      throw new AppError(
        409,
        'HOURS_OVERLAP',
        `${clashes[0]} The teacher cannot be in two branches at once.`,
        fields,
      );
    }

    const updated = await BranchModel.findByIdAndUpdate(
      id,
      { $set: { appointmentHours: { weekly, blockedDates } } },
      { returnDocument: 'after', session, runValidators: true },
    ).lean();
    if (!updated) throw notFound();
    await recordAudit(
      {
        actorId: actor.id,
        action: 'branch.appointment_hours_updated',
        entity: 'branch',
        entityId: id,
        summary: `Changed the appointment hours of the branch "${updated.name}".`,
        ip: actor.ip,
      },
      session,
    );
    return updated;
  });
  return toAdminBranch(branch);
}
