import { InboxList } from '../../features/notifications/inbox-list.tsx';
import { DeviceCard } from '../../features/push/device-card.tsx';

// Everything the academy has sent this student, newest first, with read and unread.
export function StudentNotificationsPage() {
  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <header>
        <h2 className="font-display text-title font-semibold text-ink">Notifications</h2>
        <p className="mt-1 text-ink-muted">
          Messages from your teacher, and news about your account. New ones arrive here the moment
          they are sent.
        </p>
      </header>
      <DeviceCard />
      <InboxList />
    </div>
  );
}
