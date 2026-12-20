import { access } from 'node:fs/promises';
import type { UpiSettings, UpiSettingsInput } from '@study-shack/shared';
import { AppError } from '../../lib/app-error.js';
import { deletePrivateFile, privateFilePath, savePrivateFile } from '../../lib/files.js';
import { processImage } from '../../lib/images.js';
import { withTransaction } from '../../lib/with-transaction.js';
import { recordAudit } from '../audit/audit.service.js';
import type { Actor } from '../branches/branch.service.js';
import { SettingsModel, type Settings } from './settings.model.js';
import { getAcademySettings } from './settings.service.js';

// Where students pay their fees: the academy's UPI ID and its QR code. Each fee due
// keeps its own copy of these (see fees/fee-reminder.service.ts), so changing them here
// never changes a due that was already sent.

// QR codes sit in storage/private/upi/.
const FOLDER = 'upi';
// A QR code needs far fewer pixels than a photo to scan well.
const QR_MAX_SIDE = 1200;

export interface StoredPicture {
  key: string;
  width: number;
  height: number;
}

export interface StoredUpi {
  id: string | null;
  payeeName: string;
  qrImage: StoredPicture | null;
}

function storedUpiOf(settings: Pick<Settings, 'upi' | 'academyName'> | null): StoredUpi {
  return {
    id: settings?.upi?.id ?? null,
    payeeName: settings?.upi?.payeeName ?? settings?.academyName ?? 'The Study Shack',
    qrImage: settings?.upi?.qrImage ?? null,
  };
}

function toView(upi: StoredUpi): UpiSettings {
  return {
    id: upi.id,
    payeeName: upi.payeeName,
    qr: upi.qrImage
      ? {
          // The "v" part changes with each new picture, so browsers drop the old one.
          url: `/files/settings/upi-qr?v=${upi.qrImage.key.split('/').pop()?.slice(0, 8) ?? ''}`,
          width: upi.qrImage.width,
          height: upi.qrImage.height,
        }
      : null,
  };
}

// The UPI details as they are saved, for the code that copies them onto a fee due.
export async function getStoredUpi(): Promise<StoredUpi> {
  return storedUpiOf(
    await SettingsModel.findOne({ key: 'main' }, { upi: 1, academyName: 1 }).lean(),
  );
}

export async function getUpiSettings(): Promise<UpiSettings> {
  return toView(await getStoredUpi());
}

export async function updateUpiSettings(
  input: UpiSettingsInput,
  actor: Actor,
): Promise<UpiSettings> {
  // Make sure the document exists before the transaction changes it.
  await getAcademySettings();
  const settings = await withTransaction(async (session) => {
    const updated = await SettingsModel.findOneAndUpdate(
      { key: 'main' },
      { $set: { 'upi.id': input.id ?? null, 'upi.payeeName': input.payeeName } },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) throw new Error('The settings document is missing.');
    await recordAudit(
      {
        actorId: actor.id,
        action: 'settings.upi_updated',
        entity: 'settings',
        entityId: 'main',
        summary: input.id
          ? `Set the UPI ID to ${input.id} (${input.payeeName}).`
          : 'Removed the UPI ID.',
        ip: actor.ip,
      },
      session,
    );
    return updated;
  });
  return toView(storedUpiOf(settings));
}

// Saves a new QR code, or takes the QR code away when `image` is null. The file that
// was there before is deleted once the change is saved.
async function changeQr(image: StoredPicture | null, actor: Actor): Promise<UpiSettings> {
  await getAcademySettings();
  const before = await getStoredUpi();
  const settings = await withTransaction(async (session) => {
    const updated = await SettingsModel.findOneAndUpdate(
      { key: 'main' },
      { $set: { 'upi.qrImage': image } },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) throw new Error('The settings document is missing.');
    await recordAudit(
      {
        actorId: actor.id,
        action: image ? 'settings.upi_qr_set' : 'settings.upi_qr_removed',
        entity: 'settings',
        entityId: 'main',
        summary: image ? 'Uploaded a new UPI QR code.' : 'Removed the UPI QR code.',
        ip: actor.ip,
      },
      session,
    );
    return updated;
  });
  if (before.qrImage && before.qrImage.key !== image?.key) {
    await deletePrivateFile(before.qrImage.key);
  }
  return toView(storedUpiOf(settings));
}

export async function setUpiQr(file: Buffer | undefined, actor: Actor): Promise<UpiSettings> {
  if (!file) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Choose a picture of the QR code to upload.');
  }
  const picture = await saveQrPicture(file);
  try {
    return await changeQr(picture, actor);
  } catch (error) {
    await deletePrivateFile(picture.key);
    throw error;
  }
}

export function removeUpiQr(actor: Actor): Promise<UpiSettings> {
  return changeQr(null, actor);
}

// Checks, re-makes and saves a picture of a QR code. Also used for a QR code uploaded
// with a single fee reminder.
export async function saveQrPicture(file: Buffer): Promise<StoredPicture> {
  const image = await processImage(file, QR_MAX_SIDE);
  return {
    key: await savePrivateFile(FOLDER, 'webp', image.data),
    width: image.width,
    height: image.height,
  };
}

const fileNotFound = (): AppError =>
  new AppError(404, 'FILE_NOT_FOUND', 'This file was not found.');

// Where a QR picture is on disk, or "not found" if the file is gone.
export async function qrFilePath(picture: StoredPicture | null): Promise<string> {
  if (!picture) throw fileNotFound();
  const filePath = privateFilePath(picture.key);
  try {
    await access(filePath);
  } catch {
    throw fileNotFound();
  }
  return filePath;
}

// The file behind /files/settings/upi-qr. The route lets only an admin reach it; a
// student sees the copy on their own fee due.
export async function findUpiQrFile(): Promise<string> {
  return qrFilePath((await getStoredUpi()).qrImage);
}
