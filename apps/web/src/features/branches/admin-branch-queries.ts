import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import type { AdminBranch, BranchInput } from '@study-shack/shared';
import {
  apiDelete,
  apiGet,
  apiGetList,
  apiPatch,
  apiPost,
  apiUpload,
} from '../../lib/api-client.ts';

// The admin's side of branches: the full list (hidden branches too) and every change.

export interface AdminBranchSearch {
  q: string;
  page: number;
}

export const ADMIN_BRANCH_PAGE_SIZE = 20;

export function useAdminBranches(search: AdminBranchSearch) {
  return useQuery({
    queryKey: ['admin', 'branches', 'list', search],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({
        page: String(search.page),
        limit: String(ADMIN_BRANCH_PAGE_SIZE),
      });
      if (search.q) query.set('q', search.q);
      return apiGetList<AdminBranch>(`/admin/branches?${query.toString()}`, signal);
    },
    placeholderData: keepPreviousData,
  });
}

export function useAdminBranch(id: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'branches', 'detail', id],
    queryFn: ({ signal }) => apiGet<AdminBranch>(`/admin/branches/${id ?? ''}`, signal),
    enabled: Boolean(id),
    retry: false,
  });
}

// After any change, both the admin's lists and what visitors see are out of date:
// the public branch lists, the city list and the numbers on Home.
function refreshBranches(client: QueryClient, saved?: AdminBranch): void {
  if (saved) client.setQueryData(['admin', 'branches', 'detail', saved.id], saved);
  void client.invalidateQueries({ queryKey: ['admin', 'branches', 'list'] });
  void client.invalidateQueries({ queryKey: ['branches'] });
  void client.invalidateQueries({ queryKey: ['public'] });
  void client.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
}

export function useCreateBranch() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: BranchInput) => apiPost<AdminBranch>('/admin/branches', input),
    onSuccess: (saved) => refreshBranches(client, saved),
  });
}

export function useUpdateBranch(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: BranchInput) => apiPatch<AdminBranch>(`/admin/branches/${id}`, input),
    onSuccess: (saved) => refreshBranches(client, saved),
  });
}

export function useDeleteBranch(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiDelete<{ deleted: boolean }>(`/admin/branches/${id}`),
    onSuccess: () => {
      client.removeQueries({ queryKey: ['admin', 'branches', 'detail', id] });
      refreshBranches(client);
    },
  });
}

export function useAddBranchPhotos(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (files: ReadonlyArray<File>) => {
      // Files travel as "multipart form data": one request with a part for each file.
      // JSON cannot carry a file, which is why uploads have their own helper.
      const form = new FormData();
      for (const file of files) form.append('photos', file);
      return apiUpload<AdminBranch>(`/admin/branches/${id}/photos`, form);
    },
    onSuccess: (saved) => refreshBranches(client, saved),
  });
}

export function useRemoveBranchPhoto(id: string) {
  const client = useQueryClient();
  return useMutation({
    // A photo's key is its path in storage ("branches/abc.webp"); the address wants
    // only the file name.
    mutationFn: (key: string) =>
      apiDelete<AdminBranch>(
        `/admin/branches/${id}/photos/${encodeURIComponent(key.split('/').pop() ?? key)}`,
      ),
    onSuccess: (saved) => refreshBranches(client, saved),
  });
}
