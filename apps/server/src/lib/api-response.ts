import type { Response } from 'express';

// Success envelope: { data, meta? }. Every route answers with one of these helpers.

export function sendData<T>(res: Response, data: T, status = 200): void {
  res.status(status).json({ data });
}

export interface PageMeta {
  page: number;
  limit: number;
  total: number;
}

export function sendList<T>(res: Response, items: T[], meta: PageMeta): void {
  res.status(200).json({ data: items, meta });
}
