import sharp from 'sharp';
import { AppError } from './app-error.js';

export interface ProcessedImage {
  data: Buffer;
  width: number;
  height: number;
}

const MAX_SIDE = 1600;

// Every uploaded image is decoded and written out again as WebP, at most 1600 px on its
// long side. That does three jobs at once:
// - a file that is not really an image fails to decode and is refused
// - hidden data (the camera's GPS position, the device name) is left behind
// - phone photos of several megabytes become a few hundred kilobytes
export async function processImage(
  input: Buffer,
  // The longest side allowed, in pixels. A profile photo needs far less than a classroom photo.
  maxSide: number = MAX_SIDE,
): Promise<ProcessedImage> {
  try {
    const { data, info } = await sharp(input, { failOn: 'error' })
      // Phones store a sideways photo plus a note saying "rotate me". Apply the note,
      // because the note itself is removed with the rest of the hidden data.
      .rotate()
      .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 82 })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  } catch {
    throw new AppError(
      400,
      'INVALID_IMAGE',
      'One of the files is not an image we can read. Use a JPG, PNG or WebP photo.',
    );
  }
}
