import { CalendarCheck2, ChevronDown, ChevronUp, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { attendanceMarked, type AdminStudent } from '@study-shack/shared';
import {
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Skeleton,
  SkeletonGroup,
} from '../../../components/ui/index.ts';
import { AttendanceCalendar } from '../../../features/attendance/attendance-calendar.tsx';
import { AttendanceMonths } from '../../../features/attendance/attendance-months.tsx';
import { useStudentAttendance } from '../../../features/attendance/attendance-queries.ts';
import { AttendanceRing } from '../../../features/attendance/attendance-ring.tsx';
import { AttendanceCountsRow } from '../../../features/attendance/attendance-status.tsx';
import { ApiError } from '../../../lib/api-client.ts';
import { formatDate } from '../../../lib/dates.ts';
import { formatPercent } from '../../../lib/format.ts';

// A student's attendance on their page in the admin portal: the last 30 days and each
// course at a glance, with the months and the calendar one press away.
export function StudentAttendanceCard({ student }: { student: AdminStudent }) {
  const attendance = useStudentAttendance(student.id);
  const [open, setOpen] = useState(false);
  const overview = attendance.data;
  const empty =
    overview !== undefined &&
    overview.days.length === 0 &&
    attendanceMarked(overview.last30.counts) === 0;

  return (
    <Card>
      <div className="grid gap-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="font-display text-heading font-medium text-ink">Attendance</h3>
            <p className="mt-1 text-sm text-ink-muted">
              {overview && !empty
                ? `The last 30 days, and each course from ${formatDate(overview.from)}.`
                : 'How often this student was in class.'}
            </p>
          </div>
          <ButtonLink
            to="/admin/attendance"
            variant="secondary"
            size="sm"
            leftIcon={<CalendarCheck2 aria-hidden="true" className="size-4" strokeWidth={1.5} />}
          >
            Mark attendance
          </ButtonLink>
        </div>

        {attendance.isPending ? (
          <SkeletonGroup label="Loading the attendance" className="flex flex-wrap gap-6">
            <Skeleton className="size-36 rounded-full" />
            <Skeleton className="h-36 min-w-48 flex-1 rounded-control" />
          </SkeletonGroup>
        ) : attendance.isError || !overview ? (
          <EmptyState
            tone="danger"
            icon={WifiOff}
            title="The attendance could not load"
            description={
              attendance.error instanceof ApiError
                ? attendance.error.message
                : 'Check your connection and try again.'
            }
            action={
              <Button variant="secondary" onClick={() => void attendance.refetch()}>
                Try again
              </Button>
            }
          />
        ) : empty ? (
          <EmptyState
            icon={CalendarCheck2}
            title="No attendance yet"
            description="Once you mark a day for one of this student’s courses, it shows here."
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-x-8 gap-y-5">
              <AttendanceRing
                percent={overview.last30.percent}
                label="Attendance in the last 30 days"
              />
              <div className="grid min-w-0 flex-1 gap-4">
                <AttendanceCountsRow counts={overview.last30.counts} />
                {overview.courses.length > 0 ? (
                  <ul className="grid gap-2 text-sm">
                    {overview.courses.map((course) => (
                      <li
                        key={course.courseId}
                        className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-t border-line pt-2"
                      >
                        <span className="min-w-0 break-words text-ink-muted">
                          {course.courseName}
                        </span>
                        <span className="font-medium text-ink tabular-nums">
                          {formatPercent(course.percent)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>

            <Button
              variant="ghost"
              size="sm"
              aria-expanded={open}
              className="justify-self-start"
              onClick={() => setOpen((value) => !value)}
              rightIcon={
                open ? (
                  <ChevronUp aria-hidden="true" className="size-4" strokeWidth={1.5} />
                ) : (
                  <ChevronDown aria-hidden="true" className="size-4" strokeWidth={1.5} />
                )
              }
            >
              {open ? 'Hide the months and the calendar' : 'Show the months and the calendar'}
            </Button>

            {open ? (
              <div className="grid animate-fade-in gap-8 border-t border-line pt-5">
                <AttendanceMonths months={overview.months} />
                <AttendanceCalendar days={overview.days} from={overview.from} to={overview.to} />
              </div>
            ) : null}
          </>
        )}
      </div>
    </Card>
  );
}
