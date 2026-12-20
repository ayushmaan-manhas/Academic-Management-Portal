import { ArrowRight, BellOff, CheckCheck, WifiOff } from 'lucide-react';
import { Button, ButtonLink, EmptyState } from '../../components/ui/index.ts';
import { InboxSkeleton } from './inbox-list.tsx';
import { NotificationCard } from './notification-card.tsx';
import {
  DRAWER_SIZE,
  useInbox,
  useMarkAllRead,
  useMarkRead,
  useUnreadCount,
} from './notification-queries.ts';

interface NotificationDrawerProps {
  // Whether the drawer is showing. The list is only fetched once it has been opened.
  open: boolean;
  close: () => void;
  // The portal's full notifications page.
  allTo: string;
}

// What the bell opens: the newest notifications, with a way to mark them read and a
// link to the full page.
export function NotificationDrawer({ open, close, allTo }: NotificationDrawerProps) {
  const inbox = useInbox({ unreadOnly: false, page: 1, limit: DRAWER_SIZE }, open);
  const unread = useUnreadCount();
  const markRead = useMarkRead();
  const markAll = useMarkAllRead();
  const items = inbox.data?.items;
  const more = (inbox.data?.meta.total ?? 0) - (items?.length ?? 0);

  if (inbox.isError) {
    return (
      <EmptyState
        tone="danger"
        icon={WifiOff}
        title="The notifications could not be loaded"
        action={
          <Button variant="secondary" onClick={() => void inbox.refetch()}>
            Try again
          </Button>
        }
      />
    );
  }
  if (items === undefined) return <InboxSkeleton rows={3} />;
  if (items.length === 0) {
    return (
      <EmptyState
        icon={BellOff}
        title="You're all caught up"
        description="News from the academy will appear here, the moment it is sent."
      />
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-ink-muted" aria-live="polite">
          {unread === 0 ? 'Nothing unread' : `${unread} unread`}
        </p>
        <Button
          variant="ghost"
          size="sm"
          disabled={unread === 0}
          onClick={() => markAll.mutate()}
          leftIcon={<CheckCheck aria-hidden="true" className="size-4" strokeWidth={1.5} />}
        >
          Mark all as read
        </Button>
      </div>

      <ul aria-label="Latest notifications" className="grid gap-3">
        {items.map((item) => (
          <li key={item.id}>
            <NotificationCard
              item={item}
              compact
              onMarkRead={(id) => markRead.mutate(id)}
              onNavigate={close}
            />
          </li>
        ))}
      </ul>

      <ButtonLink
        to={allTo}
        variant="secondary"
        fullWidth
        onClick={close}
        rightIcon={<ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.5} />}
      >
        {more > 0 ? `See all notifications (${more} more)` : 'See all notifications'}
      </ButtonLink>
    </div>
  );
}
