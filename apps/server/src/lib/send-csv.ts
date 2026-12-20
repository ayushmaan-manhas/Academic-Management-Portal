import type { Response } from 'express';

// Sends a CSV file (a table as plain text, which every spreadsheet program opens) as a
// download, to someone who has already passed the access check.
export function sendCsv(res: Response, file: { fileName: string; data: string }): void {
  // Keep the name to plain characters: it travels inside a header.
  const safeName = file.fileName.replace(/[^A-Za-z0-9._-]/g, '-');
  res
    .status(200)
    .set({
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${safeName}"`,
      // The file names students: no cache may keep a copy.
      'Cache-Control': 'private, no-store',
    })
    .end(file.data);
}
