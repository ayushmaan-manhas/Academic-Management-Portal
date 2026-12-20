import { z } from 'zod';

// Every list endpoint takes ?page=&limit= and answers with meta: { page, limit, total }.
export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});
export type PaginationQuery = z.infer<typeof paginationQuerySchema>;

export const pageMetaSchema = z.object({
  page: z.number(),
  limit: z.number(),
  total: z.number(),
});
export type PageMeta = z.infer<typeof pageMetaSchema>;
