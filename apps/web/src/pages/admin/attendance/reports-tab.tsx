import { CalendarDays, CalendarX2, ChartNoAxesColumn, Percent, UserRoundX } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import {
  ATTENDANCE_REPORT_MAX_DAYS,
  attendanceMarked,
  type AttendanceGroup,
  type AttendanceReportRow,
  type AttendanceSort,
} from '@study-shack/shared';
import {
  ChoiceChips,
  DataTable,
  DatePicker,
  Notice,
  Pagination,
  Select,
  type ChipOption,
  type Column,
  type SelectOption,
} from '../../../components/ui/index.ts';
import { StatTile } from '../../../components/ui/stat-tile.tsx';
import {
  REPORT_PAGE_SIZE,
  reportQuery,
  useAttendanceReport,
  useAttendanceSummary,
  type ReportFilters,
} from '../../../features/attendance/attendance-queries.ts';
import { useBranchChoices } from '../../../features/courses/course-queries.ts';
import { DownloadButton } from '../../../features/fees/download.tsx';
import { useCourseChoices } from '../../../features/students/student-queries.ts';
import { ApiError } from '../../../lib/api-client.ts';
import { addDays, formatDate, parseYmd, todayInIst } from '../../../lib/dates.ts';
import { formatNumber, formatPercent } from '../../../lib/format.ts';

const EVERY = 'every';

const GROUPS: ReadonlyArray<ChipOption<AttendanceGroup>> = [
  { value: 'student', label: 'By student' },
  { value: 'course', label: 'By course' },
];
const SORTS: ReadonlyArray<ChipOption<AttendanceSort>> = [
  { value: 'name', label: 'By name' },
  { value: 'lowest', label: 'Lowest attendance first' },
];

const daysBetween = (from: string, to: string): number => {
  const start = parseYmd(from);
  const end = parseYmd(to);
  return start && end ? Math.round((end.getTime() - start.getTime()) / 86_400_000) : 0;
};

// The % as a number and a meter. The number carries the meaning; the meter repeats it,
// so the rows can be compared at a glance.
function Share({ percent }: { percent: number | null }) {
  return (
    <div className="flex items-center justify-end gap-3 md:justify-start">
      <div
        aria-hidden="true"
        className="h-2 w-24 overflow-hidden rounded-sm bg-surface-sunken md:w-16 lg:w-24"
      >
        <div
          className="h-full origin-left rounded-r-sm bg-brand transition-transform duration-300 ease-out-expo"
          style={{ transform: `scaleX(${(percent ?? 0) / 100})` }}
        />
      </div>
      <span className="w-14 text-right text-ink tabular-nums">{formatPercent(percent)}</span>
    </div>
  );
}

const count = (value: number) => <span className="tabular-nums">{formatNumber(value)}</span>;

const countColumns: ReadonlyArray<Column<AttendanceReportRow>> = [
  { id: 'present', header: 'Present', align: 'right', cell: (row) => count(row.counts.present) },
  { id: 'late', header: 'Late', align: 'right', cell: (row) => count(row.counts.late) },
  { id: 'absent', header: 'Absent', align: 'right', cell: (row) => count(row.counts.absent) },
  { id: 'excused', header: 'Excused', align: 'right', cell: (row) => count(row.counts.excused) },
  { id: 'share', header: 'Attendance', cell: (row) => <Share percent={row.percent} /> },
];

const studentColumns: ReadonlyArray<Column<AttendanceReportRow>> = [
  {
    id: 'student',
    header: 'Student',
    primary: true,
    cell: (row) => (
      <>
        <Link to={`/admin/students/${row.id}`} className="underline-offset-4 hover:underline">
          {row.name}
        </Link>
        <span className="block text-sm font-normal whitespace-nowrap text-ink-muted">
          {row.admissionNo ?? 'No admission number'}
        </span>
      </>
    ),
  },
  { id: 'branch', header: 'Branch', cell: (row) => row.branchName ?? '–' },
  ...countColumns,
];

const courseColumns: ReadonlyArray<Column<AttendanceReportRow>> = [
  {
    id: 'course',
    header: 'Course',
    primary: true,
    cell: (row) => (
      <>
        {row.name}
        <span className="block text-sm font-normal text-ink-muted">
          {row.students === 1 ? '1 student' : `${formatNumber(row.students ?? 0)} students`}
        </span>
      </>
    ),
  },
  ...countColumns,
];

// Attendance over a range of days, one row for each student or each course, with the
// same rows as a CSV file for a spreadsheet.
export function ReportsTab() {
  const today = todayInIst();
  const [filters, setFilters] = useState<ReportFilters>({
    groupBy: 'student',
    branchId: '',
    courseId: '',
    from: addDays(today, -29),
    to: today,
    sort: 'name',
  });
  const [page, setPage] = useState(1);
  const change = (patch: Partial<ReportFilters>): void => {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
  };

  const rangeProblem =
    filters.from > filters.to
      ? 'The start date is after the end date.'
      : daysBetween(filters.from, filters.to) >= ATTENDANCE_REPORT_MAX_DAYS
        ? 'Choose a range of at most one year.'
        : null;

  const branches = useBranchChoices();
  const courses = useCourseChoices();
  const report = useAttendanceReport(filters, page, rangeProblem === null);
  const summary = useAttendanceSummary(filters, rangeProblem === null);
  const total = report.data?.meta.total ?? 0;

  const branchOptions: SelectOption[] = [
    { value: EVERY, label: 'Every branch' },
    ...(branches.data ?? []).map((branch) => ({
      value: branch.id,
      label: `${branch.name}, ${branch.address.city}`,
    })),
  ];
  const courseOptions: SelectOption[] = useMemo(
    () => [
      { value: EVERY, label: 'Every course' },
      ...(courses.data ?? [])
        .filter(
          (course) =>
            !filters.branchId || course.branches.some((branch) => branch.id === filters.branchId),
        )
        .map((course) => ({ value: course.id, label: course.name })),
    ],
    [courses.data, filters.branchId],
  );

  const figures = summary.data;
  const ready = rangeProblem === null && figures !== undefined;
  const marked = figures ? attendanceMarked(figures.counts) : 0;

  return (
    <div className="grid max-w-6xl gap-6 pt-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Select
          label="Branch"
          value={filters.branchId === '' ? EVERY : filters.branchId}
          // A course is not taught at every branch, so a new branch clears it.
          onChange={(value) => change({ branchId: value === EVERY ? '' : value, courseId: '' })}
          options={branchOptions}
        />
        <Select
          label="Course"
          value={filters.courseId === '' ? EVERY : filters.courseId}
          onChange={(value) => change({ courseId: value === EVERY ? '' : value })}
          options={courseOptions}
        />
        <DatePicker
          label="From"
          value={filters.from}
          max={today}
          onChange={(from) => change({ from })}
        />
        <DatePicker label="To" value={filters.to} max={today} onChange={(to) => change({ to })} />
      </div>

      {rangeProblem ? <Notice tone="warning">{rangeProblem}</Notice> : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile
          label="Attendance"
          icon={Percent}
          value={ready ? formatPercent(figures.percent) : rangeProblem ? '–' : undefined}
          detail={
            ready
              ? `${formatNumber(figures.counts.present + figures.counts.late)} of ${formatNumber(marked - figures.counts.excused)} attended`
              : null
          }
        />
        <StatTile
          label="Absences"
          icon={UserRoundX}
          value={ready ? formatNumber(figures.counts.absent) : rangeProblem ? '–' : undefined}
          detail={ready ? `${formatNumber(figures.counts.late)} late` : null}
        />
        <StatTile
          label="Excused"
          icon={CalendarX2}
          value={ready ? formatNumber(figures.counts.excused) : rangeProblem ? '–' : undefined}
          detail={ready ? 'left out of the %' : null}
        />
        <StatTile
          label="Days marked"
          icon={CalendarDays}
          value={ready ? formatNumber(figures.days) : rangeProblem ? '–' : undefined}
          detail={ready ? `${formatDate(figures.from)} to ${formatDate(figures.to)}` : null}
        />
      </div>

      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="flex flex-wrap gap-x-8 gap-y-4">
          <ChoiceChips
            label="One row for each"
            showLabel
            options={GROUPS}
            value={filters.groupBy}
            onChange={(groupBy) => change({ groupBy })}
          />
          <ChoiceChips
            label="Order"
            showLabel
            options={SORTS}
            value={filters.sort}
            onChange={(sort) => change({ sort })}
          />
        </div>
        {rangeProblem === null && total > 0 ? (
          <DownloadButton
            path={`/admin/attendance/report.csv?${reportQuery(filters)}`}
            fileName={`attendance-by-${filters.groupBy}-${filters.from}-to-${filters.to}.csv`}
          >
            Download CSV
          </DownloadButton>
        ) : null}
      </div>

      <DataTable
        caption={
          filters.groupBy === 'student' ? 'Attendance of each student' : 'Attendance of each course'
        }
        columns={filters.groupBy === 'student' ? studentColumns : courseColumns}
        rows={rangeProblem ? [] : report.data?.items}
        getRowId={(row) => row.id}
        isLoading={rangeProblem === null && report.isPending}
        error={
          report.isError
            ? report.error instanceof ApiError
              ? report.error.message
              : 'The report could not load.'
            : null
        }
        onRetry={() => void report.refetch()}
        empty={{
          icon: ChartNoAxesColumn,
          title: 'No attendance in these days',
          description:
            'Nothing was marked for this branch and course between these dates. Try a wider range, or mark a day first.',
        }}
      />
      <Pagination page={page} limit={REPORT_PAGE_SIZE} total={total} onPageChange={setPage} />

      <p className="text-sm leading-6 text-ink-muted">
        Attendance % = (present + late) ÷ (all marked days − excused). A student in two courses has
        two marks on a day with both classes.
      </p>
    </div>
  );
}
