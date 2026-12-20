import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import type {
  Audience,
  AudiencePreview,
  InboxItem,
  NotificationMessageInput,
  NotificationRecipient,
  PageMeta,
  SentNotification,
  UnreadCount,
} from '@study-shack/shared';
import { apiGet, apiGetList, apiPost, apiUpload } from '../../lib/api-client.ts';

// ---------- The signed-in person's inbox ----------

export const INBOX_PAGE_SIZE = 20;
// How many the bell's drawer shows.
export const DRAWER_SIZE = 8;

// The cache keys, in one place: the live connection updates these too (live-updates.ts).
export const inboxKeys = {
  all: ['me', 'notifications'] as const,
  lists: ['me', 'notifications', 'list'] as const,
  unread: ['me', 'notifications', 'unread'] as const,
};

export interface InboxSearch {
  unreadOnly: boolean;
  page: number;
  limit: number;
}

interface InboxPage {
  items: InboxItem[];
  meta: PageMeta;
}

export function useInbox(search: InboxSearch, enabled = true) {
  return useQuery({
    queryKey: [...inboxKeys.lists, search],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({
        page: String(search.page),
        limit: String(search.limit),
      });
      if (search.unreadOnly) query.set('unread', 'true');
      return apiGetList<InboxItem>(`/me/notifications?${query.toString()}`, signal);
    },
    enabled,
    placeholderData: keepPreviousData,
  });
}

// The number on the bell. The live connection keeps it right from moment to moment;
// asking again every two minutes covers a connection that is down.
export function useUnreadCount(): number {
  const query = useQuery({
    queryKey: inboxKeys.unread,
    queryFn: async ({ signal }) =>
      (await apiGet<UnreadCount>('/me/notifications/unread-count', signal)).unread,
    refetchInterval: 120_000,
  });
  return query.data ?? 0;
}

// Changes every cached page of the inbox in the same way.
function editInboxPages(client: QueryClient, change: (item: InboxItem) => InboxItem): void {
  client.setQueriesData<InboxPage>({ queryKey: inboxKeys.lists }, (page) =>
    page ? { ...page, items: page.items.map(change) } : page,
  );
}

// Marks one message as read.
//
// This is an "optimistic update": the screen changes at once, as if the server had
// already agreed, and the request follows. If the request fails, the lists are fetched
// again and show the truth. For a click this small, waiting for the server would only
// make the app feel slow.
export function useMarkRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiPost<InboxItem>(`/me/notifications/${id}/read`),
    onMutate: async (id) => {
      // A list request already on its way would put the old state back.
      await client.cancelQueries({ queryKey: inboxKeys.lists });
      const readAt = new Date().toISOString();
      let wasUnread = false;
      editInboxPages(client, (item) => {
        if (item.id !== id || item.readAt) return item;
        wasUnread = true;
        return { ...item, readAt };
      });
      if (wasUnread) {
        client.setQueryData<number>(inboxKeys.unread, (count) =>
          count === undefined ? count : Math.max(0, count - 1),
        );
      }
    },
    onError: () => client.invalidateQueries({ queryKey: inboxKeys.all }),
  });
}

export function useMarkAllRead() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () => apiPost<UnreadCount>('/me/notifications/read-all'),
    onMutate: async () => {
      await client.cancelQueries({ queryKey: inboxKeys.lists });
      const readAt = new Date().toISOString();
      editInboxPages(client, (item) => (item.readAt ? item : { ...item, readAt }));
      client.setQueryData<number>(inboxKeys.unread, 0);
    },
    onError: () => client.invalidateQueries({ queryKey: inboxKeys.all }),
    // The "unread only" list now holds nothing; fetch it again so its count is right.
    onSuccess: () => client.invalidateQueries({ queryKey: inboxKeys.lists }),
  });
}

// ---------- The admin: sending, and the sent history ----------

export const SENT_PAGE_SIZE = 20;
export const RECIPIENT_PAGE_SIZE = 20;

// Who a choice of audience would reach right now. `audience` is null while the choice
// is incomplete (a branch not yet picked).
export function useAudiencePreview(audience: Audience | null) {
  return useQuery({
    queryKey: ['admin', 'notifications', 'preview', audience],
    queryFn: () => apiPost<AudiencePreview>('/admin/notifications/preview', { audience }),
    enabled: audience !== null,
    // Students come and go rarely, but a stale count on a "send" screen misleads.
    staleTime: 10_000,
    retry: false,
  });
}

export interface NotificationDraft extends NotificationMessageInput {
  audience: Audience;
  files: File[];
}

// Sends a message. It travels as a form with files: the text as JSON in the "payload"
// field, and the photos beside it.
export function useSendNotification() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ files, ...payload }: NotificationDraft) => {
      const form = new FormData();
      form.append('payload', JSON.stringify(payload));
      for (const file of files) form.append('images', file);
      return apiUpload<SentNotification>('/admin/notifications', form);
    },
    onSuccess: (sent) => {
      client.setQueryData(['admin', 'notifications', 'detail', sent.id], sent);
      void client.invalidateQueries({ queryKey: ['admin', 'notifications', 'list'] });
      void client.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
    },
  });
}

export function useSentNotifications(page: number) {
  return useQuery({
    queryKey: ['admin', 'notifications', 'list', page],
    queryFn: ({ signal }) =>
      apiGetList<SentNotification>(
        `/admin/notifications?page=${page}&limit=${SENT_PAGE_SIZE}`,
        signal,
      ),
    placeholderData: keepPreviousData,
  });
}

// One sent message. People read it over the following minutes, so the read count is
// asked for again every half minute while the page is open.
export function useSentNotification(id: string | undefined) {
  return useQuery({
    queryKey: ['admin', 'notifications', 'detail', id],
    queryFn: ({ signal }) => apiGet<SentNotification>(`/admin/notifications/${id ?? ''}`, signal),
    enabled: Boolean(id),
    refetchInterval: 30_000,
    retry: false,
  });
}

export type ReadFilter = 'all' | 'unread' | 'read';

export function useRecipients(id: string | undefined, read: ReadFilter, page: number) {
  return useQuery({
    queryKey: ['admin', 'notifications', 'recipients', id, { read, page }],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({
        page: String(page),
        limit: String(RECIPIENT_PAGE_SIZE),
      });
      if (read !== 'all') query.set('read', read);
      return apiGetList<NotificationRecipient>(
        `/admin/notifications/${id ?? ''}/recipients?${query.toString()}`,
        signal,
      );
    },
    enabled: Boolean(id),
    refetchInterval: 30_000,
    placeholderData: keepPreviousData,
  });
}
