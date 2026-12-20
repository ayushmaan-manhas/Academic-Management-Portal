import { Check, Clock3, Minus, X, type LucideIcon } from 'lucide-react';
import {
  ATTENDANCE_STATUS_LABELS,
  ATTENDANCE_STATUSES,
  type AttendanceCounts,
  type AttendanceStatus,
} from '@study-shack/shared';
import { cn } from '../../lib/cn.ts';
import { formatNumber } from '../../lib/format.ts';

// How each status looks. Colour is never the only sign: each status has its own
// shape (a tick, a cross, a clock, a dash) and its word or letter beside it. That
// matters most in the light theme, where the red and the amber are close together.
interface StatusStyle {
  icon: LucideIcon;
  // The icon's colour.
  ink: string;
  // A soft fill with an outline, for a calendar square or a chosen button.
  tint: string;
}

export const ATTENDANCE_STYLE: Record<AttendanceStatus, StatusStyle> = {
  present: { icon: Check, ink: 'text-success', tint: 'border-success/50 bg-success/15' },
  absent: { icon: X, ink: 'text-danger', tint: 'border-danger/50 bg-danger/15' },
  late: { icon: Clock3, ink: 'text-warning', tint: 'border-warning/50 bg-warning/15' },
  excused: { icon: Minus, ink: 'text-info', tint: 'border-info/50 bg-info/15' },
};

// The status's shape in its colour, for a legend or a table cell.
export function StatusMark({
  status,
  className,
}: {
  status: AttendanceStatus;
  className?: string;
}) {
  const { icon: Icon, ink, tint } = ATTENDANCE_STYLE[status];
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex size-5 shrink-0 items-center justify-center rounded-md border',
        tint,
        className,
      )}
    >
      <Icon className={cn('size-3.5', ink)} strokeWidth={2.5} />
    </span>
  );
}

// "Present", with its mark in front.
export function AttendanceStatusLabel({ status }: { status: AttendanceStatus }) {
  return (
    <span className="inline-flex items-center gap-2 text-ink">
      <StatusMark status={status} />
      {ATTENDANCE_STATUS_LABELS[status]}
    </span>
  );
}

// The four counts in a row, each with its mark and word. It doubles as the legend of
// the calendar next to it.
export function AttendanceCountsRow({
  counts,
  className,
}: {
  counts: AttendanceCounts;
  className?: string;
}) {
  return (
    <ul className={cn('flex flex-wrap gap-x-5 gap-y-2 text-sm', className)}>
      {ATTENDANCE_STATUSES.map((status) => (
        <li key={status} className="inline-flex items-center gap-2 text-ink-muted">
          <StatusMark status={status} />
          <span>
            <span className="font-medium text-ink tabular-nums">
              {formatNumber(counts[status])}
            </span>{' '}
            {ATTENDANCE_STATUS_LABELS[status].toLowerCase()}
          </span>
        </li>
      ))}
    </ul>
  );
}
