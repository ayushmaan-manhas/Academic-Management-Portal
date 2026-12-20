import {
  ArrowLeft,
  CircleCheck,
  CircleDashed,
  Clock,
  ExternalLink,
  Mail,
  MailCheck,
  MailX,
  SearchX,
  Users,
  WifiOff,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router';
import type { EmailStatus, NotificationRecipient } from '@study-shack/shared';
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  ChoiceChips,
  DataTable,
  EmptyState,
  Pagination,
  Skeleton,
  SkeletonGroup,
  type BadgeTone,
  type ChipOption,
  type Column,
} from '../../../components/ui/index.ts';
import { LinkedText } from '../../../features/courses/linked-text.tsx';
import { PhotoGallery } from '../../../features/courses/photo-gallery.tsx';
import {
  RECIPIENT_PAGE_SIZE,
  useRecipients,
  useSentNotification,
  type ReadFilter,
} from '../../../features/notifications/notification-queries.ts';
import { ReadProgress } from '../../../features/notifications/read-progress.tsx';
import { ApiError } from '../../../lib/api-client.ts';
import { formatDateTime } from '../../../lib/dates.ts';

const FILTERS: ReadonlyArray<ChipOption<ReadFilter>> = [
  { value: 'all', label: 'Everyone' },
  { value: 'unread', label: 'Not read yet' },
  { value: 'read', label: 'Read' },
];

// Each email state has its own icon and words, so it never depends on colour alone.
const EMAIL: Record<
  Exclude<EmailStatus, 'none'>,
  { label: string; tone: BadgeTone; icon: LucideIcon }
> = {
  queued: { label: 'Email on its way', tone: 'info', icon: Clock },
  sent: { label: 'Email sent', tone: 'success', icon: MailCheck },
  failed: { label: 'Email failed', tone: 'danger', icon: MailX },
};

function recipientColumns(withEmail: boolean): ReadonlyArray<Column<NotificationRecipient>> {
  return [
    {
      id: 'student',
      header: 'Student',
      primary: true,
      cell: (row) => (
        <div className="grid gap-0.5">
          {row.studentId ? (
            <Link
              to={`/admin/students/${row.studentId}`}
              className="font-medium break-words text-ink underline-offset-4 hover:underline"
            >
              {row.name}
            </Link>
          ) : (
            <span className="font-medium break-words text-ink">{row.name}</span>
          )}
          {row.admissionNo ? (
            <span className="text-sm text-ink-muted">{row.admissionNo}</span>
          ) : null}
        </div>
      ),
    },
    {
      id: 'read',
      header: 'In the portal',
      cell: (row) =>
        row.readAt ? (
          <Badge tone="success" icon={CircleCheck}>
            Read {formatDateTime(row.readAt)}
          </Badge>
        ) : (
          <Badge tone="neutral" icon={CircleDashed}>
            Not read yet
          </Badge>
        ),
    },
    ...(withEmail
      ? [
          {
            id: 'email',
            header: 'Email',
            cell: (row: NotificationRecipient) => {
              if (row.emailStatus === 'none') {
                return <span className="text-sm text-ink-muted">No email address</span>;
              }
              const { label, tone, icon } = EMAIL[row.emailStatus];
              return (
                <Badge tone={tone} icon={icon}>
                  {label}
                </Badge>
              );
            },
          },
        ]
      : []),
  ];
}

// One sent message: what it said, how far it has been read, and who has not read it.
export function AdminNotificationPage() {
  const { id } = useParams();
  const notification = useSentNotification(id);
  const [filter, setFilter] = useState<ReadFilter>('all');
  const [page, setPage] = useState(1);
  const recipients = useRecipients(id, filter, page);

  const back = (
    <ButtonLink
      to="/admin/notifications?tab=sent"
      variant="ghost"
      size="sm"
      leftIcon={<ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />}
    >
      Sent messages
    </ButtonLink>
  );

  if (notification.isPending) {
    return (
      <div className="mx-auto grid max-w-4xl gap-6">
        <div>{back}</div>
        <SkeletonGroup label="Loading the message" className="grid gap-6">
          <Skeleton className="h-56 rounded-card" />
          <Skeleton className="h-72 rounded-card" />
        </SkeletonGroup>
      </div>
    );
  }

  if (notification.isError) {
    const missing = notification.error instanceof ApiError && notification.error.status === 404;
    return (
      <div className="mx-auto grid max-w-4xl gap-6">
        <div>{back}</div>
        <Card padded={false}>
          <EmptyState
            tone="danger"
            icon={missing ? SearchX : WifiOff}
            title={missing ? 'This message was not found' : 'The message could not load'}
            description={
              missing
                ? 'It may have been opened from an old link.'
                : 'Check your connection and try again.'
            }
            action={
              missing ? (
                <ButtonLink to="/admin/notifications?tab=sent" variant="secondary">
                  See the sent messages
                </ButtonLink>
              ) : (
                <Button variant="secondary" onClick={() => void notification.refetch()}>
                  Try again
                </Button>
              )
            }
          />
        </Card>
      </div>
    );
  }

  const sent = notification.data;
  const changeFilter = (next: ReadFilter): void => {
    setFilter(next);
    setPage(1);
  };

  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <div>{back}</div>

      <Card>
        <article aria-label={sent.title} className="grid gap-5">
          <header className="grid gap-2">
            <h2 className="font-display text-title font-semibold break-words text-ink">
              {sent.title}
            </h2>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink-muted">
              <span>Sent {formatDateTime(sent.createdAt)}</span>
              <Badge tone="brand" icon={Users}>
                {sent.audience.label}
              </Badge>
              {sent.sendEmail ? (
                <Badge tone="info" icon={Mail}>
                  Also by email
                </Badge>
              ) : null}
            </div>
          </header>

          <LinkedText text={sent.body} className="text-ink" />

          {sent.link ? (
            <p>
              <a
                href={sent.link}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-10 max-w-full items-center gap-2 rounded-full border border-line bg-glass px-4 text-sm font-medium text-ink transition-colors duration-150 hover:border-brand/50"
              >
                <ExternalLink
                  aria-hidden="true"
                  className="size-4 shrink-0 text-brand"
                  strokeWidth={1.5}
                />
                <span className="truncate">{sent.link}</span>
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </p>
          ) : null}

          <PhotoGallery photos={sent.images} title={sent.title} />

          <div className="border-t border-line pt-5">
            <ReadProgress read={sent.readCount} total={sent.recipientCount} className="max-w-sm" />
          </div>
        </article>
      </Card>

      <section aria-labelledby="recipients-heading" className="grid gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 id="recipients-heading" className="font-display text-lg font-medium text-ink">
              Who it went to
            </h3>
            <p className="mt-1 text-sm text-ink-muted">
              {sent.recipientCount === 1 ? '1 student' : `${sent.recipientCount} students`}. The
              list refreshes by itself as people read it.
            </p>
          </div>
          <ChoiceChips label="Show" options={FILTERS} value={filter} onChange={changeFilter} />
        </div>

        <DataTable
          caption={
            filter === 'unread'
              ? 'Students who have not read it yet'
              : filter === 'read'
                ? 'Students who have read it'
                : 'Students it went to'
          }
          columns={recipientColumns(sent.sendEmail)}
          rows={recipients.data?.items}
          getRowId={(row) => row.id}
          isLoading={recipients.isPending}
          error={
            recipients.isError
              ? recipients.error instanceof ApiError
                ? recipients.error.message
                : 'The list could not load.'
              : null
          }
          onRetry={() => void recipients.refetch()}
          empty={
            filter === 'unread'
              ? {
                  icon: CircleCheck,
                  title: 'Everyone has read it',
                  description: 'Nobody is left on the “not read yet” list.',
                }
              : filter === 'read'
                ? {
                    icon: CircleDashed,
                    title: 'Nobody has read it yet',
                    description: 'Names appear here as students open the message.',
                  }
                : { icon: Users, title: 'Nobody received this message' }
          }
        />
        <Pagination
          page={page}
          limit={RECIPIENT_PAGE_SIZE}
          total={recipients.data?.meta.total ?? 0}
          onPageChange={setPage}
        />
      </section>
    </div>
  );
}
