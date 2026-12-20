import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getEnv } from '../config/env.js';
import { randomId } from './secure-tokens.js';

// Where uploaded files live on disk.
//   storage/public/   served to everyone at /uploads (only branch photos)
//   storage/private/  never served directly: only through routes that check who is
//                     asking (study material photos; later QR codes, payment
//                     screenshots and student photos)
// The database stores a "key": the file's path inside one of those folders,
// always with forward slashes, e.g. "branches/k3J9x.webp".

// apps/server/storage (this file is at apps/server/src/lib).
const DEFAULT_STORAGE = fileURLToPath(new URL('../../storage/', import.meta.url));

export function storageRoot(): string {
  return getEnv().STORAGE_DIR ?? DEFAULT_STORAGE;
}

export function publicStorageDir(): string {
  return path.join(storageRoot(), 'public');
}

export function privateStorageDir(): string {
  return path.join(storageRoot(), 'private');
}

// The address a public file is served at.
export function publicFileUrl(key: string): string {
  return `/uploads/${key}`;
}

// Turns a key into a path on disk, refusing anything that would step outside the folder.
function resolveInside(root: string, key: string): string {
  const full = path.resolve(root, key);
  const base = path.resolve(root);
  if (!full.startsWith(base + path.sep)) {
    throw new Error(`The file key "${key}" points outside the storage folder.`);
  }
  return full;
}

// Saves a file under a new random name and returns its key. A random name means one
// upload can never overwrite another, and nobody can guess a file's address.
async function saveFile(
  root: string,
  folder: string,
  extension: string,
  data: Buffer,
): Promise<string> {
  const key = `${folder}/${randomId()}.${extension}`;
  const target = resolveInside(root, key);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, data);
  return key;
}

export function savePublicFile(folder: string, extension: string, data: Buffer): Promise<string> {
  return saveFile(publicStorageDir(), folder, extension, data);
}

// Deletes a file. A file that is already gone is not an error.
export async function deletePublicFile(key: string): Promise<void> {
  await rm(resolveInside(publicStorageDir(), key), { force: true });
}

export function savePrivateFile(folder: string, extension: string, data: Buffer): Promise<string> {
  return saveFile(privateStorageDir(), folder, extension, data);
}

export async function deletePrivateFile(key: string): Promise<void> {
  await rm(resolveInside(privateStorageDir(), key), { force: true });
}

// Where a private file is on disk, for a route that has already checked access.
export function privateFilePath(key: string): string {
  return resolveInside(privateStorageDir(), key);
}
