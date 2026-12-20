import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ContactMessage, ContactStatus } from '@study-shack/shared';
import { apiGetList, apiPatch, apiPost } from '../../lib/api-client.ts';

// The admin's inbox of messages sent from the Contact us page.

export const MESSAGE_PAGE_SIZE = 20;

export interface MessageSearch {
  status: ContactStatus | 'all';
  page: number;
}

export function useContactMessages(search: MessageSearch) {
  return useQuery({
    queryKey: ['admin', 'contact-messages', 'list', search],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({
        page: String(search.page),
        limit: String(MESSAGE_PAGE_SIZE),
      });
      if (search.status !== 'all') query.set('status', search.status);
      return apiGetList<ContactMessage>(`/admin/contact-messages?${query.toString()}`, signal);
    },
    placeholderData: keepPreviousData,
  });
}

// How many messages are still new, for the count beside "Messages" in the menu. It
// asks for one message and reads the total from the reply, and checks again every minute.
export function useNewMessageCount(enabled: boolean): number {
  const query = useQuery({
    enabled,
    queryKey: ['admin', 'contact-messages', 'new-count'],
    queryFn: async ({ signal }) =>
      (await apiGetList<ContactMessage>('/admin/contact-messages?status=new&limit=1', signal)).meta
        .total,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });
  return query.data ?? 0;
}

export function useUpdateMessage() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...change }: { id: string; status?: ContactStatus; adminNote?: string }) =>
      apiPatch<ContactMessage>(`/admin/contact-messages/${id}`, change),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'contact-messages'] }),
  });
}

export function useReplyToMessage() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: string }) =>
      apiPost<ContactMessage>(`/admin/contact-messages/${id}/reply`, { body }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['admin', 'contact-messages'] }),
  });
}
