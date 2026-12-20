import type { Request, RequestHandler } from 'express';
import multer, { MulterError } from 'multer';
import { AppError } from '../lib/app-error.js';

interface ImageUploadOptions {
  // The form field that carries the files.
  field: string;
  maxFiles: number;
  maxMegabytes?: number;
}

// Reads image files from a multipart form (the kind of request a file picker sends).
// The files are held in memory, never written to disk as they arrive: they are only
// saved after sharp has decoded and re-encoded them (see lib/images.ts).
export function imageUpload({
  field,
  maxFiles,
  maxMegabytes = 8,
}: ImageUploadOptions): RequestHandler {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxMegabytes * 1024 * 1024, files: maxFiles },
  }).array(field, maxFiles);

  return (req, res, next) => {
    upload(req, res, (err: unknown) => {
      if (!err) {
        next();
        return;
      }
      if (err instanceof MulterError) {
        const message =
          err.code === 'LIMIT_FILE_SIZE'
            ? `Each photo can be at most ${maxMegabytes} MB.`
            : err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE'
              ? `Upload at most ${maxFiles} photos at a time.`
              : 'The upload could not be read. Try again.';
        next(new AppError(400, 'UPLOAD_REJECTED', message));
        return;
      }
      next(err);
    });
  };
}

// The files multer found, as buffers.
export function uploadedFiles(req: Request): Buffer[] {
  const files = req.files;
  return Array.isArray(files) ? files.map((file) => file.buffer) : [];
}

// A form with files can only carry text fields, so structured data travels as JSON in
// one field named "payload". This turns that field back into the request body, ready
// for validate(). Put it after imageUpload() and before validate().
export const payloadField: RequestHandler = (req, _res, next) => {
  const raw: unknown = (req.body as Record<string, unknown> | undefined)?.payload;
  if (typeof raw !== 'string') {
    throw new AppError(400, 'VALIDATION_ERROR', 'The details are missing from the form.');
  }
  try {
    req.body = JSON.parse(raw) as unknown;
  } catch {
    throw new AppError(400, 'VALIDATION_ERROR', 'The details in the form could not be read.');
  }
  next();
};
