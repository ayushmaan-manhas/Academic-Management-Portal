import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Material, MyCourse, MyProfile, MyProfileUpdateInput } from '@study-shack/shared';
import { apiDelete, apiGet, apiGetList, apiPatch, apiUpload } from '../../lib/api-client.ts';
import { photoForm } from './student-queries.ts';

// What a signed-in student sees of their own record. None of these addresses carries
// an id for the student: the API reads who is asking from the login.

export const MY_MATERIAL_PAGE_SIZE = 10;

export function useMyProfile() {
  return useQuery({
    queryKey: ['me', 'profile'],
    queryFn: ({ signal }) => apiGet<MyProfile>('/me/profile', signal),
  });
}

export function useUpdateMyProfile() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: MyProfileUpdateInput) => apiPatch<MyProfile>('/me/profile', input),
    onSuccess: (saved) => client.setQueryData(['me', 'profile'], saved),
  });
}

export function useSetMyPhoto() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => apiUpload<MyProfile>('/me/photo', photoForm(file), 'PUT'),
    onSuccess: (saved) => client.setQueryData(['me', 'profile'], saved),
  });
}

export function useRemoveMyPhoto() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiDelete<MyProfile>('/me/photo'),
    onSuccess: (saved) => client.setQueryData(['me', 'profile'], saved),
  });
}

// The courses the student is in now.
export function useMyCourses() {
  return useQuery({
    queryKey: ['me', 'courses'],
    queryFn: ({ signal }) => apiGet<MyCourse[]>('/me/courses', signal),
  });
}

// The study material of one of those courses, newest first, pinned items at the top.
export function useMyMaterials(courseId: string | undefined, page: number) {
  return useQuery({
    queryKey: ['me', 'materials', courseId, page],
    queryFn: ({ signal }) =>
      apiGetList<Material>(
        `/me/courses/${courseId ?? ''}/materials?page=${page}&limit=${MY_MATERIAL_PAGE_SIZE}`,
        signal,
      ),
    enabled: Boolean(courseId),
    placeholderData: keepPreviousData,
    // A course the student is not in will not open by asking again.
    retry: false,
  });
}
