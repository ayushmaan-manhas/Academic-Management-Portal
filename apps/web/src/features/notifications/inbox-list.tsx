import { BellOff, CheckCheck, MailCheck, WifiOff } from 'lucide-react';
import { useState } from 'react';
import {
  Button,
  ChoiceChips,
  EmptyState,
  Pagination,
  Skeleton,
  SkeletonGroup,
  Switch,
  toast,
  type ChipOption,
} from '../../components/ui/index.ts';
import { NotificationCard } from './notification-card.tsx';
import {
  INBOX_PAGE_SIZE,
  useInbox,
  useMarkAllRead,
  useMarkRead,
  useUnreadCount,
} from './notification-queries.ts';
import { setSoundOn, useSoundSetting } from './sound.ts';

type Filter = 'all' | 'unread';

const FILTERS: ReadonlyArray<ChipOption<Filter>> = [
  { value: 'all', label: 'All' },
  { value: 'unread', label: 'Unread' },
];

// Placeholders shaped like notification cards, shown while the list loads.
export function InboxSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <SkeletonGroup label="Loading notifications" className="grid gap-3">
      {Array.from({ length: rows }, (_, index) => (
        <div
          key={index}
          className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 rounded-card border border-line bg-glass p-4"
        >
          <Skeleton className="size-10 rounded-full" />
          <div className="grid gap-2.5">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3.5 w-3/4" />
          </div>
        </div>
      ))}
    </SkeletonGroup>
  );
}

// A person's whole inbox, with read and unread, a page at a time. The student's
// Notifications page and the admin's "Received" tab both show this.
export function InboxList() {
  const [filter, setFilter] = useState<Filter>('all');
  const [page, setPage] = useState(1);
  const inbox = useInbox({ unreadOnly: filter === 'unread', page, limit: INBOX_PAGE_SIZE });
  const unread = useUnreadCount();
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const soundOn = useSoundSetting();

  const items = inbox.data?.items;
  const total = inbox.data?.meta.total ?? 0;

  const changeFilter = (next: Filter): void => {
    setFilter(next);
    setPage(1);
  };

  const markEverything = (): void => {
    markAll.mutate(undefined, {
      onSuccess: () => toast.success('Everything is marked as read'),
      onError: () => toast.error('That could not be saved. Please try again.'),
    });
  };

  return (
    <div className="grid gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ChoiceChips
          label="Show"
          options={FILTERS}
          value={filter}
          onChange={changeFilter}
          className="shrink-0"
        />
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-ink-muted" aria-live="polite">
            {unread === 0 ? 'Nothing unread' : `${unread} unread`}
          </p>
          <Button
            variant="secondary"
            size="sm"
            disabled={unread === 0}
            loading={markAll.isPending}
            onClick={markEverything}
            leftIcon={<CheckCheck aria-hidden="true" className="size-4" strokeWidth={1.5} />}
          >
            Mark all as read
          </Button>
        </div>
      </div>

      {inbox.isError ? (
        <EmptyState
          tone="danger"
          icon={WifiOff}
          title="The notifications could not be loaded"
          description="Check your connection and try again."
          action={
            <Button variant="secondary" onClick={() => void inbox.refetch()}>
              Try again
            </Button>
          }
        />
      ) : items === undefined ? (
        <InboxSkeleton />
      ) : items.length === 0 ? (
        filter === 'unread' ? (
          <EmptyState
            icon={MailCheck}
            title="You're all caught up"
            description="There is nothing unread."
            action={
              <Button variant="secondary" onClick={() => changeFilter('all')}>
                Show all notifications
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={BellOff}
            title="No notifications yet"
            description="News from the academy will appear here, the moment it is sent."
          />
        )
      ) : (
        <ul aria-label="Notifications" className="grid gap-3">
          {items.map((item) => (
            <li key={item.id}>
              <NotificationCard item={item} onMarkRead={(id) => markRead.mutate(id)} />
            </li>
          ))}
        </ul>
      )}

      <Pagination page={page} limit={INBOX_PAGE_SIZE} total={total} onPageChange={setPage} />

      <div className="border-t border-line pt-5">
        <Switch
          label="Play a soft sound for a new notification"
          description="Only while this site is open on this device."
          checked={soundOn}
          onChange={(event) => setSoundOn(event.currentTarget.checked)}
        />
      </div>
    </div>
  );
}
