import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import type {
  AdminCourse,
  AdminStudent,
  AdminStudentCreateInput,
  AdminStudentRow,
  AdminStudentUpdateInput,
  CreatedStudent,
  RegistrationCount,
  TemporaryPassword,
} from '@study-shack/shared';
import {
  apiDelete,
  apiGet,
  apiGetList,
  apiPatch,
  apiPost,
  apiPut,
  apiUpload,
} from '../../lib/api-client.ts';

// The admin's side of students: the registrations queue, the list, one student's
// record, their courses and fees, and their account.

export const STUDENT_PAGE_SIZE = 20;

export type RegistrationStatus = 'pending' | 'rejected';

export function useRegistrations(status: RegistrationStatus, page: number) {
  return useQuery({
    queryKey: ['admin', 'registrations', 'list', { status, page }],
    queryFn: ({ signal }) =>
      apiGetList<AdminStudentRow>(
        `/admin/registrations?status=${status}&page=${page}&limit=${STUDENT_PAGE_SIZE}`,
        signal,
      ),
    placeholderData: keepPreviousData,
  });
}

// How many registrations are waiting, for the badge beside "Registrations".
export function usePendingRegistrationCount(enabled: boolean): number {
  const query = useQuery({
    queryKey: ['admin', 'registrations', 'count'],
    queryFn: ({ signal }) => apiGet<RegistrationCount>('/admin/registrations/count', signal),
    enabled,
    // A family may register at any moment; look again every minute.
    refetchInterval: 60_000,
  });
  return query.data?.pending ?? 0;
}

export interface StudentSearch {
  q: string;
  // '' lists active and disabled students together.
  status: 'active' | 'disabled' | '';
  branchId: string;
  courseId: string;
  board: string;
  classLevel: string;
  page: number;
}

export function useAdminStudents(search: StudentSearch) {
  return useQuery({
    queryKey: ['admin', 'students', 'list', search],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({
        page: String(search.page),
        limit: String(STUDENT_PAGE_SIZE),
      });
      for (const key of ['q', 'status', 'branchId', 'courseId', 'board', 'classLevel'] as const) {
        if (search[key]) query.set(key, search[key]);
      }
      return apiGetList<AdminStudentRow>(`/admin/students?${query.toString()}`, signal);
    },
    placeholderData: keepPreviousData,
  });
}

export function useAdminStudent(id: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'students', 'detail', id],
    queryFn: ({ signal }) => apiGet<AdminStudent>(`/admin/students/${id ?? ''}`, signal),
    enabled: Boolean(id),
    retry: false,
  });
}

// Every active course, for giving a student their courses. The list is fetched a
// hundred at a time until it is complete.
export function useCourseChoices() {
  return useQuery({
    queryKey: ['admin', 'courses', 'list', 'choices'],
    queryFn: async ({ signal }) => {
      const all: AdminCourse[] = [];
      for (let page = 1; ; page += 1) {
        const { items, meta } = await apiGetList<AdminCourse>(
          `/admin/courses?status=active&page=${page}&limit=100`,
          signal,
        );
        all.push(...items);
        if (items.length === 0 || all.length >= meta.total) return all;
      }
    },
  });
}

// After any change to a student: put the fresh record in place, and refresh the lists,
// the waiting count, the public "students" figure and the audit log.
function refreshStudents(client: QueryClient, saved?: AdminStudent): void {
  if (saved) client.setQueryData(['admin', 'students', 'detail', saved.id], saved);
  void client.invalidateQueries({ queryKey: ['admin', 'students', 'list'] });
  void client.invalidateQueries({ queryKey: ['admin', 'registrations'] });
  void client.invalidateQueries({ queryKey: ['public'] });
  void client.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
}

export interface EnrollmentChoice {
  courseId: string;
  // In paise.
  monthlyFee: number;
}

export function useApproveRegistration(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (enrollments: EnrollmentChoice[]) =>
      apiPost<AdminStudent>(`/admin/registrations/${id}/approve`, { enrollments }),
    onSuccess: (saved) => refreshStudents(client, saved),
  });
}

export function useRejectRegistration(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (reason: string) =>
      apiPost<AdminStudent>(`/admin/registrations/${id}/reject`, { reason }),
    onSuccess: (saved) => refreshStudents(client, saved),
  });
}

export function useCreateStudent() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminStudentCreateInput) =>
      apiPost<CreatedStudent>('/admin/students', input),
    onSuccess: (created) => refreshStudents(client, created.student),
  });
}

export function useUpdateStudent(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AdminStudentUpdateInput) =>
      apiPatch<AdminStudent>(`/admin/students/${id}`, input),
    onSuccess: (saved) => refreshStudents(client, saved),
  });
}

// Sends the student's courses as they should be from now on. A course left out is
// ended (its history is kept); a new one starts today.
export function useSetEnrollments(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (enrollments: EnrollmentChoice[]) =>
      apiPut<AdminStudent>(`/admin/students/${id}/enrollments`, { enrollments }),
    onSuccess: (saved) => refreshStudents(client, saved),
  });
}

export function useResetStudentPassword(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (emailPassword: boolean) =>
      apiPost<TemporaryPassword>(`/admin/students/${id}/reset-password`, { emailPassword }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['admin', 'students', 'detail', id] });
      void client.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
    },
  });
}

export function useSetStudentDisabled(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (disabled: boolean) =>
      apiPost<AdminStudent>(`/admin/students/${id}/${disabled ? 'disable' : 'enable'}`),
    onSuccess: (saved) => refreshStudents(client, saved),
  });
}

export function photoForm(file: File): FormData {
  const form = new FormData();
  form.append('photo', file);
  return form;
}

export function useSetStudentPhoto(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (file: File) =>
      apiUpload<AdminStudent>(`/admin/students/${id}/photo`, photoForm(file), 'PUT'),
    onSuccess: (saved) => refreshStudents(client, saved),
  });
}

export function useRemoveStudentPhoto(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiDelete<AdminStudent>(`/admin/students/${id}/photo`),
    onSuccess: (saved) => refreshStudents(client, saved),
  });
}
