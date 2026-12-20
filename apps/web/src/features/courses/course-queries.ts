import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import type {
  AdminBranch,
  AdminCourse,
  CourseInput,
  CourseStatus,
  Material,
  MaterialInput,
} from '@study-shack/shared';
import {
  apiDelete,
  apiGet,
  apiGetList,
  apiPatch,
  apiPost,
  apiUpload,
} from '../../lib/api-client.ts';

// The admin's side of courses and their study material.

export interface AdminCourseSearch {
  q: string;
  // '' lists courses of every status.
  status: CourseStatus | '';
  branchId: string;
  page: number;
}

export const ADMIN_COURSE_PAGE_SIZE = 20;
export const MATERIAL_PAGE_SIZE = 10;

export function useAdminCourses(search: AdminCourseSearch) {
  return useQuery({
    queryKey: ['admin', 'courses', 'list', search],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({
        page: String(search.page),
        limit: String(ADMIN_COURSE_PAGE_SIZE),
      });
      if (search.q) query.set('q', search.q);
      if (search.status) query.set('status', search.status);
      if (search.branchId) query.set('branchId', search.branchId);
      return apiGetList<AdminCourse>(`/admin/courses?${query.toString()}`, signal);
    },
    placeholderData: keepPreviousData,
  });
}

export function useAdminCourse(id: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'courses', 'detail', id],
    queryFn: ({ signal }) => apiGet<AdminCourse>(`/admin/courses/${id ?? ''}`, signal),
    enabled: Boolean(id),
    retry: false,
  });
}

// Every branch, for choosing where a course is taught. The branches screen pages its
// list 20 at a time; a course form must offer them all, or saving would drop the rest.
export function useBranchChoices() {
  return useQuery({
    queryKey: ['admin', 'branches', 'list', 'choices'],
    queryFn: async ({ signal }) =>
      (await apiGetList<AdminBranch>('/admin/branches?page=1&limit=100', signal)).items,
  });
}

// A change to a course also changes what visitors see: the courses explorer on Home,
// the "Courses here" list on each branch page and the course count.
function refreshCourses(client: QueryClient, saved?: AdminCourse): void {
  if (saved) client.setQueryData(['admin', 'courses', 'detail', saved.id], saved);
  void client.invalidateQueries({ queryKey: ['admin', 'courses', 'list'] });
  void client.invalidateQueries({ queryKey: ['courses'] });
  void client.invalidateQueries({ queryKey: ['branches', 'detail'] });
  void client.invalidateQueries({ queryKey: ['public'] });
  void client.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
}

export function useCreateCourse() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CourseInput) => apiPost<AdminCourse>('/admin/courses', input),
    onSuccess: (saved) => refreshCourses(client, saved),
  });
}

export function useUpdateCourse(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: CourseInput) => apiPatch<AdminCourse>(`/admin/courses/${id}`, input),
    onSuccess: (saved) => refreshCourses(client, saved),
  });
}

// Archiving takes a course off the website and out of the choices for new students,
// and keeps everything about it. Restoring brings it back.
export function useSetCourseArchived(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (archived: boolean) =>
      apiPost<AdminCourse>(`/admin/courses/${id}/${archived ? 'archive' : 'restore'}`),
    onSuccess: (saved) => refreshCourses(client, saved),
  });
}

export function useDeleteCourse(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiDelete<{ deleted: boolean }>(`/admin/courses/${id}`),
    onSuccess: () => {
      client.removeQueries({ queryKey: ['admin', 'courses', 'detail', id] });
      client.removeQueries({ queryKey: ['admin', 'materials', id] });
      refreshCourses(client);
    },
  });
}

// ---------- Study material ----------

export function useMaterials(courseId: string, page: number) {
  return useQuery({
    queryKey: ['admin', 'materials', courseId, page],
    queryFn: ({ signal }) =>
      apiGetList<Material>(
        `/admin/courses/${courseId}/materials?page=${page}&limit=${MATERIAL_PAGE_SIZE}`,
        signal,
      ),
    placeholderData: keepPreviousData,
  });
}

// After a change to one item: the course's list, and the number of items shown on the
// course and in the list of courses.
function refreshMaterials(client: QueryClient, courseId: string): Promise<void> {
  void client.invalidateQueries({ queryKey: ['admin', 'courses'] });
  void client.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
  return client.invalidateQueries({ queryKey: ['admin', 'materials', courseId] });
}

function photoForm(files: ReadonlyArray<File>): FormData {
  // Files travel as "multipart form data": one request with a part for each file.
  const form = new FormData();
  for (const file of files) form.append('images', file);
  return form;
}

export interface NewMaterial {
  input: MaterialInput;
  // Photos to put on the item as soon as it exists.
  files: ReadonlyArray<File>;
}

export interface CreatedMaterial {
  material: Material;
  // Set when the item was saved but its photos were not.
  photoProblem: string | null;
}

export function useCreateMaterial(courseId: string) {
  const client = useQueryClient();
  return useMutation({
    // Two steps: the item's text is saved first, then the photos are sent to it. If the
    // photos fail, the item stays, and the screen says that only the photos are missing.
    mutationFn: async ({ input, files }: NewMaterial): Promise<CreatedMaterial> => {
      const material = await apiPost<Material>(`/admin/courses/${courseId}/materials`, input);
      if (files.length === 0) return { material, photoProblem: null };
      try {
        const withPhotos = await apiUpload<Material>(
          `/admin/materials/${material.id}/images`,
          photoForm(files),
        );
        return { material: withPhotos, photoProblem: null };
      } catch (error) {
        return {
          material,
          photoProblem: error instanceof Error ? error.message : 'The upload failed.',
        };
      }
    },
    onSuccess: () => refreshMaterials(client, courseId),
  });
}

export function useUpdateMaterial(courseId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: MaterialInput }) =>
      apiPatch<Material>(`/admin/materials/${id}`, input),
    onSuccess: () => refreshMaterials(client, courseId),
  });
}

export function useDeleteMaterial(courseId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiDelete<{ deleted: boolean }>(`/admin/materials/${id}`),
    onSuccess: () => refreshMaterials(client, courseId),
  });
}

export function useAddMaterialImages(courseId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, files }: { id: string; files: ReadonlyArray<File> }) =>
      apiUpload<Material>(`/admin/materials/${id}/images`, photoForm(files)),
    onSuccess: () => refreshMaterials(client, courseId),
  });
}

export function useRemoveMaterialImage(courseId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, key }: { id: string; key: string }) =>
      apiDelete<Material>(`/admin/materials/${id}/images/${encodeURIComponent(key)}`),
    onSuccess: () => refreshMaterials(client, courseId),
  });
}
