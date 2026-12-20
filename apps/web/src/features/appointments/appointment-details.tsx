import { CalendarClock, MapPin, MessageSquareText, Phone, Tag } from 'lucide-react';
import type { Appointment } from '@study-shack/shared';
import { formatMeeting, formatTime } from '../../lib/dates.ts';
import { formatPhone, telHref } from '../../lib/format.ts';
import { PURPOSE_LABELS } from './appointment-status.tsx';

const iconClasses = 'mt-0.5 size-5 shrink-0 text-brand';

// When, where and why: the facts of one booking, as the person who made it sees them.
export function AppointmentDetails({ appointment }: { appointment: Appointment }) {
  const { branch } = appointment;
  return (
    <ul className="grid gap-4 text-sm">
      <li className="flex items-start gap-3">
        <CalendarClock aria-hidden="true" className={iconClasses} strokeWidth={1.5} />
        <span className="min-w-0">
          <span className="block font-medium text-ink">{formatMeeting(appointment.startAt)}</span>
          <span className="block text-ink-muted">
            Until {formatTime(appointment.endAt)}, India time
          </span>
        </span>
      </li>
      <li className="flex items-start gap-3">
        <MapPin aria-hidden="true" className={iconClasses} strokeWidth={1.5} />
        {branch ? (
          <span className="min-w-0">
            <span className="block font-medium text-ink">
              {branch.name}, {branch.city}
            </span>
            <span className="block leading-6 text-ink-muted">{branch.addressLine}</span>
          </span>
        ) : (
          <span className="text-ink-muted">This branch is no longer listed</span>
        )}
      </li>
      {branch ? (
        <li className="flex items-start gap-3">
          <Phone aria-hidden="true" className={iconClasses} strokeWidth={1.5} />
          <a
            href={telHref(branch.phone)}
            className="rounded-sm text-ink underline-offset-4 hover:underline"
          >
            {formatPhone(branch.phone)}
          </a>
        </li>
      ) : null}
      <li className="flex items-start gap-3">
        <Tag aria-hidden="true" className={iconClasses} strokeWidth={1.5} />
        <span className="text-ink">{PURPOSE_LABELS[appointment.purpose]}</span>
      </li>
      {appointment.message ? (
        <li className="flex items-start gap-3">
          <MessageSquareText aria-hidden="true" className={iconClasses} strokeWidth={1.5} />
          <span className="min-w-0 leading-6 whitespace-pre-line text-ink-muted">
            {appointment.message}
          </span>
        </li>
      ) : null}
    </ul>
  );
}

// What the current status means for the person who booked, in a sentence.
export function statusSentence(appointment: Appointment): string {
  switch (appointment.status) {
    case 'pending':
      return 'The teacher has your request and will confirm it. You will get an email when that happens.';
    case 'confirmed':
      return 'The teacher has confirmed this time. See you there.';
    case 'cancelled':
      return appointment.cancelledBy === 'admin'
        ? 'The academy cancelled this booking.'
        : 'You cancelled this booking.';
    case 'completed':
      return 'This visit has taken place. Thank you for coming.';
    case 'no_show':
      return 'This visit was marked as not attended.';
  }
}
