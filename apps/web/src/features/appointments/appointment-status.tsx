import {
  CalendarCheck,
  CalendarX,
  CircleCheck,
  Hourglass,
  UserX,
  type LucideIcon,
} from 'lucide-react';
import type { AppointmentStatus } from '@study-shack/shared';
import { Badge, type BadgeTone } from '../../components/ui/index.ts';

// Each status has its own icon and words, so it never depends on colour alone.
export const APPOINTMENT_STATUS: Record<
  AppointmentStatus,
  { label: string; tone: BadgeTone; icon: LucideIcon }
> = {
  pending: { label: 'Waiting for confirmation', tone: 'warning', icon: Hourglass },
  confirmed: { label: 'Confirmed', tone: 'success', icon: CalendarCheck },
  cancelled: { label: 'Cancelled', tone: 'danger', icon: CalendarX },
  completed: { label: 'Completed', tone: 'neutral', icon: CircleCheck },
  no_show: { label: 'Did not attend', tone: 'neutral', icon: UserX },
};

export function AppointmentStatusBadge({ status }: { status: AppointmentStatus }) {
  const { label, tone, icon } = APPOINTMENT_STATUS[status];
  return (
    <Badge tone={tone} icon={icon}>
      {label}
    </Badge>
  );
}

// Kept here, not imported from the shared package, so that screens which only show a
// booking do not download the form-checking library with it.
export const PURPOSE_LABELS = {
  admission: 'Admission enquiry',
  fees: 'Fees',
  progress: 'Progress discussion',
  other: 'Something else',
} as const;

export const RELATION_LABELS = {
  parent: 'Parent or guardian',
  student: 'Student',
} as const;
