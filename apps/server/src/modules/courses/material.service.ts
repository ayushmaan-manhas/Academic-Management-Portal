import { access } from 'node:fs/promises';
import type { Types } from 'mongoose';
import {
  MAX_MATERIAL_IMAGES,
  type Material as MaterialView,
  type MaterialInput,
  type MaterialListQuery,
  type UserRole,
} from '@study-shack/shared';
import type { PageMeta } from '../../lib/api-response.js';
import { AppError } from '../../lib/app-error.js';
import { deletePrivateFile, privateFilePath, savePrivateFile } from '../../lib/files.js';
import { processImage } from '../../lib/images.js';
import { withTransaction } from '../../lib/with-transaction.js';
import { recordAudit } from '../audit/audit.service.js';
import { notifyCourseStudents } from '../notifications/notification.service.js';
import type { Actor } from '../branches/branch.service.js';
import { isEnrolledIn } from '../students/enrollment.service.js';
import { CourseModel } from './course.model.js';
import { MaterialModel, type Material } from './material.model.js';

type StoredMaterial = Material & { _id: Types.ObjectId };

// Photos of study material sit in storage/private/materials/.
const FOLDER = 'materials';
const keyOf = (fileName: string): string => `${FOLDER}/${fileName}`;
const fileNameOf = (key: string): string => key.slice(FOLDER.length + 1);

const notFound = (): AppError =>
  new AppError(404, 'MATERIAL_NOT_FOUND', 'This study material was not found.');
const courseNotFound = (): AppError =>
  new AppError(404, 'COURSE_NOT_FOUND', 'This course was not found.');
const fileNotFound = (): AppError =>
  new AppError(404, 'FILE_NOT_FOUND', 'This file was not found.');

export function toMaterialView(material: StoredMaterial): MaterialView {
  const id = String(material._id);
  return {
    id,
    courseId: String(material.courseId),
    title: material.title,
    description: material.description,
    links: material.links.map((link) => ({ label: link.label, url: link.url })),
    images: material.images.map((image) => {
      const fileName = fileNameOf(image.key);
      return {
        key: fileName,
        // Not a public address: the request must carry a login that may see this item.
        url: `/files/materials/${id}/${fileName}`,
        width: image.width,
        height: image.height,
      };
    }),
    pinned: material.pinned,
    createdAt: material.createdAt.toISOString(),
    updatedAt: material.updatedAt.toISOString(),
  };
}

async function courseName(courseId: Types.ObjectId | string): Promise<string> {
  const course = await CourseModel.findById(courseId, { name: 1 }).lean();
  return course?.name ?? 'a deleted course';
}

// ---------- Reading ----------

export async function listMaterials(
  courseId: string,
  query: MaterialListQuery,
): Promise<{ items: MaterialView[]; meta: PageMeta }> {
  if (!(await CourseModel.exists({ _id: courseId }))) throw courseNotFound();
  const [materials, total] = await Promise.all([
    MaterialModel.find({ courseId })
      // Pinned first, then the newest.
      .sort({ pinned: -1, createdAt: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    MaterialModel.countDocuments({ courseId }),
  ]);
  return {
    items: materials.map(toMaterialView),
    meta: { page: query.page, limit: query.limit, total },
  };
}

// ---------- Writing ----------

export async function createMaterial(
  courseId: string,
  input: MaterialInput,
  actor: Actor,
): Promise<MaterialView> {
  const course = await CourseModel.findById(courseId, { name: 1 }).lean();
  if (!course) throw courseNotFound();

  const material = await withTransaction(async (session) => {
    const [created] = await MaterialModel.create(
      [
        {
          courseId,
          title: input.title,
          description: input.description,
          links: input.links,
          pinned: input.pinned,
          createdBy: actor.id,
        },
      ],
      { session },
    );
    if (!created) throw new Error('The study material was not created.');
    if (input.notifyStudents) {
      await notifyCourseStudents(
        course,
        {
          event: 'material.created',
          title: `New study material: ${input.title}`,
          body: `${input.title} was added to ${course.name}.`,
          link: `/student/materials/${courseId}`,
        },
        session,
      );
    }
    await recordAudit(
      {
        actorId: actor.id,
        action: 'material.created',
        entity: 'material',
        entityId: created.id,
        summary: `Added the study material "${input.title}" to ${course.name}.`,
        ip: actor.ip,
      },
      session,
    );
    return created.toObject();
  });
  return toMaterialView(material);
}

export async function updateMaterial(
  id: string,
  input: MaterialInput,
  actor: Actor,
): Promise<MaterialView> {
  const material = await withTransaction(async (session) => {
    const updated = await MaterialModel.findByIdAndUpdate(
      id,
      {
        $set: {
          title: input.title,
          description: input.description,
          links: input.links,
          pinned: input.pinned,
        },
      },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) throw notFound();
    await recordAudit(
      {
        actorId: actor.id,
        action: 'material.updated',
        entity: 'material',
        entityId: id,
        summary: `Edited the study material "${updated.title}".`,
        ip: actor.ip,
      },
      session,
    );
    return updated;
  });
  return toMaterialView(material);
}

export async function deleteMaterial(id: string, actor: Actor): Promise<void> {
  const material = await withTransaction(async (session) => {
    const removed = await MaterialModel.findByIdAndDelete(id, { session }).lean();
    if (!removed) throw notFound();
    await recordAudit(
      {
        actorId: actor.id,
        action: 'material.deleted',
        entity: 'material',
        entityId: id,
        summary: `Deleted the study material "${removed.title}" from ${await courseName(removed.courseId)}.`,
        ip: actor.ip,
      },
      session,
    );
    return removed;
  });
  // Files are not part of the database transaction, so they go only after it succeeds.
  await Promise.all(material.images.map((image) => deletePrivateFile(image.key)));
}

// ---------- Photos ----------

const tooMany = (): AppError =>
  new AppError(
    400,
    'TOO_MANY_PHOTOS',
    `A study material item can have at most ${MAX_MATERIAL_IMAGES} photos. Remove one first.`,
  );

export async function addMaterialImages(
  id: string,
  files: Buffer[],
  actor: Actor,
): Promise<MaterialView> {
  if (files.length === 0) {
    throw new AppError(400, 'NO_FILES', 'Choose at least one photo to upload.');
  }
  const existing = await MaterialModel.findById(id, { images: 1 }).lean();
  if (!existing) throw notFound();
  if (existing.images.length + files.length > MAX_MATERIAL_IMAGES) throw tooMany();

  // Check every file before saving any, so one bad file does not leave half an upload.
  const processed = await Promise.all(files.map((file) => processImage(file)));
  const images = await Promise.all(
    processed.map(async (image) => ({
      key: await savePrivateFile(FOLDER, 'webp', image.data),
      width: image.width,
      height: image.height,
    })),
  );

  try {
    const material = await withTransaction(async (session) => {
      const updated = await MaterialModel.findOneAndUpdate(
        // "There is no photo at position (limit - new ones)" means there is still room
        // for all the new ones. Checking it in the same step as the write keeps the
        // limit true even when two uploads arrive together.
        { _id: id, [`images.${MAX_MATERIAL_IMAGES - images.length}`]: { $exists: false } },
        { $push: { images: { $each: images } } },
        { returnDocument: 'after', session },
      ).lean();
      if (!updated) {
        if (await MaterialModel.exists({ _id: id }).session(session)) throw tooMany();
        throw notFound();
      }
      await recordAudit(
        {
          actorId: actor.id,
          action: 'material.photos_added',
          entity: 'material',
          entityId: id,
          summary: `Added ${images.length === 1 ? 'a photo' : `${images.length} photos`} to the study material "${updated.title}".`,
          ip: actor.ip,
        },
        session,
      );
      return updated;
    });
    return toMaterialView(material);
  } catch (error) {
    // The database did not take the photos, so do not leave their files behind.
    await Promise.all(images.map((image) => deletePrivateFile(image.key)));
    throw error;
  }
}

export async function removeMaterialImage(
  id: string,
  fileName: string,
  actor: Actor,
): Promise<MaterialView> {
  const key = keyOf(fileName);
  const material = await withTransaction(async (session) => {
    const updated = await MaterialModel.findOneAndUpdate(
      { _id: id, 'images.key': key },
      { $pull: { images: { key } } },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) throw new AppError(404, 'PHOTO_NOT_FOUND', 'This photo was not found.');
    await recordAudit(
      {
        actorId: actor.id,
        action: 'material.photo_removed',
        entity: 'material',
        entityId: id,
        summary: `Removed a photo from the study material "${updated.title}".`,
        ip: actor.ip,
      },
      session,
    );
    return updated;
  });
  await deletePrivateFile(key);
  return toMaterialView(material);
}

// ---------- Serving a photo ----------

// May this person see this item?
//
// The admin sees everything. A student sees the material of the courses they are
// enrolled in right now, and nothing else.
export function maySee(
  viewer: { id: string; role: UserRole },
  material: Pick<StoredMaterial, 'courseId'>,
): Promise<boolean> {
  if (viewer.role === 'admin') return Promise.resolve(true);
  return isEnrolledIn(viewer.id, material.courseId);
}

// Finds the file behind /files/materials/:materialId/:key, after checking that the
// person asking may see it. Every refusal is the same "not found", so the answer never
// tells a stranger whether a photo exists.
export async function findMaterialImage(
  materialId: string,
  fileName: string,
  viewer: { id: string; role: UserRole },
): Promise<string> {
  const key = keyOf(fileName);
  // The photo must belong to this very item. Asking for another item's file through
  // an item you may see finds nothing.
  const material = await MaterialModel.findOne({ _id: materialId, 'images.key': key }).lean();
  if (!material || !(await maySee(viewer, material))) throw fileNotFound();

  const filePath = privateFilePath(key);
  try {
    await access(filePath);
  } catch {
    throw fileNotFound();
  }
  return filePath;
}
