import { MATERIAL_IMAGE_MAX_MB } from '@study-shack/shared';

// The kinds of picture the upload accepts. The server checks again by decoding the file.
export const PHOTO_TYPES = 'image/jpeg,image/png,image/webp';

// Checks chosen photos before they are sent: how many there is room for, and the size
// of each. Returns what is wrong in plain words, or null when they can go.
export function checkPhotos(
  files: ReadonlyArray<File>,
  room: number,
  // The largest file allowed. Study material's limit unless another is given.
  maxMegabytes: number = MATERIAL_IMAGE_MAX_MB,
): string | null {
  if (files.length > room) {
    if (room <= 0) return 'This item already has all the photos it can hold. Remove one first.';
    return room === 1
      ? 'There is room for 1 more photo. Choose one.'
      : `There is room for ${room} more photos. Choose fewer.`;
  }
  const tooBig = files.find((file) => file.size > maxMegabytes * 1024 * 1024);
  if (tooBig) {
    return `“${tooBig.name}” is larger than ${maxMegabytes} MB. Choose a smaller photo.`;
  }
  return null;
}
