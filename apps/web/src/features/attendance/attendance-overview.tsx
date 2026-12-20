import { CalendarCheck2, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { attendanceMarked, type AttendanceOverview as Overview } from '@study-shack/shared';
import { Button, Card, EmptyState, Skeleton, SkeletonGroup } from '../../components/ui/index.ts';
import { ApiError } from '../../lib/api-client.ts';
import { cn } from '../../lib/cn.ts';
import { formatDate } from '../../lib/dates.ts';
import { formatNumber, formatPercent } from '../../lib/format.ts';
import { AttendanceCalendar } from './attendance-calendar.tsx';
import { AttendanceMonths } from './attendance-months.tsx';
import { AttendanceRing } from './attendance-ring.tsx';
import { AttendanceCountsRow } from './attendance-status.tsx';

function Section({
  title,
  note,
  children,
  className,
}: {
  title: string;
  note?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Card className={className}>
      <div className="grid gap-5">
        <div>
          <h3 className="font-display text-heading font-medium text-ink">{title}</h3>
          {note ? <p className="mt-1 text-sm text-ink-muted">{note}</p> : null}
        </div>
        {children}
      </div>
    </Card>
  );
}

// One course's share as a number and a meter. The number carries the meaning; the
// meter repeats it, so the courses can be compared at a glance.
function CourseRow({ course }: { course: Overview['courses'][number] }) {
  const share = (course.percent ?? 0) / 100;
  const marked = attendanceMarked(course.counts);
  return (
    <li className="grid gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <span className="min-w-0 font-medium break-words text-ink">{course.courseName}</span>
        <span className="text-ink tabular-nums">{formatPercent(course.percent)}</span>
      </div>
      <div aria-hidden="true" className="h-2 overflow-hidden rounded-sm bg-surface-sunken">
        {/* Full width and scaled, so only transform changes when the figure does. */}
        <div
          className="h-full origin-left rounded-r-sm bg-brand transition-transform duration-300 ease-out-expo"
          style={{ transform: `scaleX(${share})` }}
        />
      </div>
      <p className="text-sm text-ink-muted">
        {marked === 1 ? '1 class marked' : `${formatNumber(marked)} classes marked`}:{' '}
        {formatNumber(course.counts.present)} present, {formatNumber(course.counts.late)} late,{' '}
        {formatNumber(course.counts.absent)} absent, {formatNumber(course.counts.excused)} excused
      </p>
    </li>
  );
}

interface AttendanceOverviewProps {
  overview: Overview | undefined;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  // Who the figures are about, for the empty state: "You have" or "This student has".
  subject: 'you' | 'student';
  className?: string;
}

// One student's attendance: the last 30 days as a ring, each month as a bar, each
// course as a meter and each day on a calendar. The student's own page and the admin's
// page about a student both show this.
export function AttendanceOverview({
  overview,
  isLoading,
  error,
  onRetry,
  subject,
  className,
}: AttendanceOverviewProps) {
  if (isLoading) {
    return (
      <SkeletonGroup label="Loading the attendance" className={cn('grid gap-6', className)}>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
          <Skeleton className="h-64 rounded-card" />
          <Skeleton className="h-64 rounded-card" />
        </div>
        <Skeleton className="h-80 rounded-card" />
      </SkeletonGroup>
    );
  }
  if (error || !overview) {
    return (
      <Card padded={false} className={className}>
        <EmptyState
          tone="danger"
          icon={WifiOff}
          title="The attendance could not load"
          description={
            error instanceof ApiError ? error.message : 'Check your connection and try again.'
          }
          action={
            <Button variant="secondary" onClick={onRetry}>
              Try again
            </Button>
          }
        />
      </Card>
    );
  }
  if (overview.days.length === 0 && attendanceMarked(overview.last30.counts) === 0) {
    return (
      <Card padded={false} className={className}>
        <EmptyState
          icon={CalendarCheck2}
          title="No attendance yet"
          description={
            subject === 'you'
              ? 'Once the teacher marks attendance for your classes, your days show here.'
              : 'Once you mark attendance for this student’s classes, their days show here.'
          }
        />
      </Card>
    );
  }

  const range = `${formatDate(overview.from)} to ${formatDate(overview.to)}`;
  return (
    <div className={cn('grid gap-6', className)}>
      <div className="grid gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <Section title="The last 30 days">
          <div className="flex flex-wrap items-center gap-6">
            <AttendanceRing
              percent={overview.last30.percent}
              label="Attendance in the last 30 days"
            />
            <AttendanceCountsRow counts={overview.last30.counts} className="flex-col gap-y-2.5" />
          </div>
          <p className="text-sm leading-6 text-ink-muted">
            Present and late both count as attended. An excused day is left out, so it neither helps
            nor hurts.
          </p>
        </Section>
        <Section title="Month by month" note={range}>
          <AttendanceMonths months={overview.months} />
        </Section>
      </div>

      {overview.courses.length > 0 ? (
        <Section title="By course" note={range}>
          <ul className="grid gap-6 md:grid-cols-2 md:gap-x-10">
            {overview.courses.map((course) => (
              <CourseRow key={course.courseId} course={course} />
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Day by day" note={range}>
        <AttendanceCountsRow counts={overview.range.counts} />
        <AttendanceCalendar days={overview.days} from={overview.from} to={overview.to} />
      </Section>
    </div>
  );
}
