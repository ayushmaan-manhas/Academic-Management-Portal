import { Inbox, Mail, PenLine, Send } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { SentNotification } from '@study-shack/shared';
import {
  Badge,
  ButtonLink,
  DataTable,
  Pagination,
  Tabs,
  type Column,
} from '../../../components/ui/index.ts';
import { InboxList } from '../../../features/notifications/inbox-list.tsx';
import { DeviceCard } from '../../../features/push/device-card.tsx';
import {
  SENT_PAGE_SIZE,
  useSentNotifications,
  useUnreadCount,
} from '../../../features/notifications/notification-queries.ts';
import { ApiError } from '../../../lib/api-client.ts';
import { formatDateTime } from '../../../lib/dates.ts';

const columns: ReadonlyArray<Column<SentNotification>> = [
  {
    id: 'message',
    header: 'Message',
    primary: true,
    cell: (row) => (
      <div className="grid max-w-md gap-0.5">
        <Link
          to={`/admin/notifications/${row.id}`}
          className="font-medium break-words text-ink underline-offset-4 hover:underline"
        >
          {row.title}
        </Link>
        <span className="line-clamp-1 text-sm break-words text-ink-muted">{row.body}</span>
      </div>
    ),
  },
  {
    id: 'audience',
    header: 'Sent to',
    cell: (row) => (
      <div className="grid gap-1">
        <span className="break-words text-ink">{row.audience.label}</span>
        {row.sendEmail ? (
          <span>
            <Badge tone="info" icon={Mail}>
              Also by email
            </Badge>
          </span>
        ) : null}
      </div>
    ),
  },
  {
    id: 'read',
    header: 'Read',
    cell: (row) => (
      <span className="tabular-nums">
        {row.readCount} of {row.recipientCount}
      </span>
    ),
  },
  { id: 'sent', header: 'Sent', cell: (row) => formatDateTime(row.createdAt) },
];

// The messages the teacher has sent, newest first, each with how many have read it.
function SentHistory() {
  const [page, setPage] = useState(1);
  const sent = useSentNotifications(page);

  return (
    <div className="grid gap-5">
      <DataTable
        caption="Sent messages"
        columns={columns}
        rows={sent.data?.items}
        getRowId={(row) => row.id}
        isLoading={sent.isPending}
        error={
          sent.isError
            ? sent.error instanceof ApiError
              ? sent.error.message
              : 'The sent messages could not load.'
            : null
        }
        onRetry={() => void sent.refetch()}
        empty={{
          icon: Send,
          title: 'Nothing sent yet',
          description:
            'Write to one student, a course, a class, a branch or everyone. Each message shows here with how many have read it.',
          action: (
            <ButtonLink
              to="/admin/notifications/new"
              leftIcon={<PenLine aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            >
              Write a message
            </ButtonLink>
          ),
        }}
      />
      <Pagination
        page={page}
        limit={SENT_PAGE_SIZE}
        total={sent.data?.meta.total ?? 0}
        onPageChange={setPage}
      />
    </div>
  );
}

type TabId = 'received' | 'sent';

// Notifications for the admin: what she has received (registrations, bookings, contact
// messages) and what she has sent. The open tab is kept in the address, so a link or
// the Back button returns to the same one.
export function AdminNotificationsPage() {
  const [params, setParams] = useSearchParams();
  const unread = useUnreadCount();
  const tab: TabId = params.get('tab') === 'sent' ? 'sent' : 'received';

  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-title font-semibold text-ink">Notifications</h2>
          <p className="mt-1 max-w-2xl text-ink-muted">
            News for you as it happens, and the messages you send to students.
          </p>
        </div>
        <ButtonLink
          to="/admin/notifications/new"
          leftIcon={<PenLine aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Write a message
        </ButtonLink>
      </header>

      <DeviceCard />

      <Tabs
        label="Notifications"
        value={tab}
        onChange={(id) => setParams(id === 'sent' ? { tab: 'sent' } : {}, { replace: true })}
        tabs={[
          {
            id: 'received',
            label: unread > 0 ? `Received (${unread})` : 'Received',
            icon: <Inbox aria-hidden="true" className="size-4" strokeWidth={1.5} />,
            content: (
              <div className="max-w-3xl pt-5">
                <InboxList />
              </div>
            ),
          },
          {
            id: 'sent',
            label: 'Sent',
            icon: <Send aria-hidden="true" className="size-4" strokeWidth={1.5} />,
            content: (
              <div className="pt-5">
                <SentHistory />
              </div>
            ),
          },
        ]}
      />
    </div>
  );
}
