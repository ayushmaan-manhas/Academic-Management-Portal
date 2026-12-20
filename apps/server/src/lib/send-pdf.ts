import type { Response } from 'express';

// Sends a PDF as a download, to someone who has already passed the access check.
export function sendPdf(res: Response, file: { fileName: string; data: Buffer }): void {
  // Keep the name to plain characters: it travels inside a header.
  const safeName = file.fileName.replace(/[^A-Za-z0-9._-]/g, '-');
  res
    .status(200)
    .set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${safeName}"`,
      'Content-Length': String(file.data.length),
      // A receipt or statement is one person's money: no cache may keep a copy.
      'Cache-Control': 'private, no-store',
    })
    .end(file.data);
}
