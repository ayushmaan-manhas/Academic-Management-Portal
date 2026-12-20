import type { Response } from 'express';

// Sends a private file to someone who has already passed the access check.
export function sendPrivateImage(res: Response, filePath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    res.sendFile(
      filePath,
      {
        headers: {
          'Content-Type': 'image/webp',
          // "private" keeps shared caches (a school's proxy) from storing the photo.
          // "no-cache" makes the browser ask again each time, so the access check
          // runs on every view; an unchanged photo is answered with a tiny "304".
          'Cache-Control': 'private, no-cache',
        },
      },
      (error) => {
        if (error) reject(error);
        else resolve();
      },
    );
  });
}
