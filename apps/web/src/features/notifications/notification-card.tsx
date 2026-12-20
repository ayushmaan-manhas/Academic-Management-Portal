import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  Check,
  ClipboardList,
  ExternalLink,
  Images,
  IndianRupee,
  Mail,
  Megaphone,
  PartyPopper,
  type LucideIcon,
} from 'lucide-react';
import { Link } from 'react-router';
import type { InboxItem } from '@study-shack/shared';
import { Badge, Button, buttonClasses } from '../../components/ui/index.ts';
import { cn } from '../../lib/cn.ts';
import { formatDateTime, formatTimeAgo } from '../../lib/dates.ts';
import { LinkedText } from '../courses/linked-text.tsx';
import { PhotoGallery } from '../courses/photo-gallery.tsx';
import { isInternalLink } from './live-updates.ts';

// The picture beside a notification says what kind of news it is.
function iconFor(item: Pick<InboxItem, 'kind' | 'event'>): LucideIcon {
  const event = item.event ?? '';
  if (event === 'registration.approved') return PartyPopper;
  if (event.startsWith('registration.')) return ClipboardList;
  if (event.startsWith('appointment.')) return CalendarClock;
  if (event.startsWith('contact.')) return Mail;
  if (event.startsWith('material.')) return BookOpen;
  if (item.kind === 'fee_reminder') return IndianRupee;
  return Megaphone;
}

interface NotificationCardProps {
  item: InboxItem;
  // The short form for the bell's drawer: two lines of text, and no photos.
  compact?: boolean;
  onMarkRead: (id: string) => void;
  // Called when a link to a page of this site is followed, e.g. to close the drawer.
  onNavigate?: () => void;
}

// One notification. An unread one carries the word "New" and a marker, never colour alone.
export function NotificationCard({
  item,
  compact = false,
  onMarkRead,
  onNavigate,
}: NotificationCardProps) {
  const Icon = iconFor(item);
  const unread = item.readAt === null;
  const photoCount = item.images.length;
  const linkClasses = buttonClasses({ variant: 'secondary', size: 'sm' });

  return (
    <article
      aria-label={unread ? `${item.title} (new)` : item.title}
      className={cn(
        'relative grid grid-cols-[auto_minmax(0,1fr)] gap-x-3.5 rounded-card border p-4 transition-colors duration-200',
        unread ? 'border-brand/45 bg-brand/10' : 'border-line bg-glass',
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'grid size-10 place-items-center rounded-full border',
          unread ? 'border-brand/50 bg-brand/15 text-brand' : 'border-line text-ink-muted',
        )}
      >
        <Icon className="size-5" strokeWidth={1.5} />
      </span>

      <div className="grid min-w-0 gap-2">
        <header className="grid gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <h3 className="min-w-0 font-medium break-words text-ink">{item.title}</h3>
            {unread ? (
              <Badge tone="brand" icon={null}>
                New
              </Badge>
            ) : null}
          </div>
          <p className="text-xs text-ink-muted">
            <time dateTime={item.createdAt} title={formatDateTime(item.createdAt)}>
              {formatTimeAgo(item.createdAt)}
            </time>
          </p>
        </header>

        {compact ? (
          <p className="line-clamp-2 text-sm leading-6 break-words text-ink-muted">{item.body}</p>
        ) : (
          <LinkedText text={item.body} className="text-sm text-ink" />
        )}

        {compact && photoCount > 0 ? (
          <p className="flex items-center gap-1.5 text-xs text-ink-muted">
            <Images aria-hidden="true" className="size-4" strokeWidth={1.5} />
            {photoCount === 1 ? '1 photo' : `${photoCount} photos`}
          </p>
        ) : null}
        {compact ? null : (
          <PhotoGallery
            photos={item.images}
            title={item.title}
            className="max-w-md grid-cols-4 sm:grid-cols-5 lg:grid-cols-5"
          />
        )}

        {item.link || unread ? (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {isInternalLink(item.link) ? (
              <Link
                to={item.link}
                onClick={() => {
                  if (unread) onMarkRead(item.id);
                  onNavigate?.();
                }}
                className={linkClasses}
              >
                Open
                <ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.5} />
              </Link>
            ) : item.link ? (
              <a
                href={item.link}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  if (unread) onMarkRead(item.id);
                }}
                className={linkClasses}
              >
                <ExternalLink aria-hidden="true" className="size-4" strokeWidth={1.5} />
                Open link
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            ) : null}
            {unread ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onMarkRead(item.id)}
                leftIcon={<Check aria-hidden="true" className="size-4" strokeWidth={1.5} />}
              >
                Mark as read
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}
