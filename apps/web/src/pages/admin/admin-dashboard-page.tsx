import {
  AlarmClock,
  Building2,
  CalendarCheck,
  CalendarClock,
  ClipboardList,
  GraduationCap,
  History,
  IndianRupee,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { Link } from 'react-router';
import type { AdminDashboard } from '@study-shack/shared';
import { ButtonLink, EmptyState } from '../../components/ui/index.ts';
import { StatTile } from '../../components/ui/stat-tile.tsx';
import { useAuth } from '../../features/auth/auth-store.ts';
import {
  DashboardError,
  DashboardPanel,
  PanelSkeleton,
} from '../../features/dashboard/dashboard-panel.tsx';
import { useAdminDashboard } from '../../features/dashboard/dashboard-queries.ts';
import { FeeMonthsChart } from '../../features/fees/fee-months-chart.tsx';
import { formatDate, formatDateTime } from '../../lib/dates.ts';
import { formatInr, formatInrWhole, formatNumber, formatPercent } from '../../lib/format.ts';
import { PortalGreeting } from '../portal/portal-greeting.tsx';

// The admin's home: what is waiting for her today, and how the academy is doing.
//
// Every figure comes from one request (GET /admin/dashboard), and the server works each
// one out with the same code as the list it links to, so a number here always matches
// the screen behind it.
export function AdminDashboardPage() {
  const { user } = useAuth();
  const dashboard = useAdminDashboard();

  return (
    <div className="grid gap-6">
      <PortalGreeting name={user?.name ?? 'there'}>
        Here is what is waiting for you today, and how every branch is doing.
      </PortalGreeting>

      {dashboard.isPending ? (
        <Loading />
      ) : dashboard.isError ? (
        <DashboardError
          message={dashboard.error.message}
          onRetry={() => void dashboard.refetch()}
        />
      ) : (
        <Loaded data={dashboard.data} />
      )}
    </div>
  );
}

const TILE_GRID = 'grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5';
// Five tiles in two columns leave the last one alone, so it takes the whole row.
const LAST_TILE = 'col-span-2 md:col-span-1';
const PANEL_GRID = 'grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]';

function Loading() {
  return (
    <>
      <div className={TILE_GRID}>
        <StatTile label="Registrations to answer" icon={ClipboardList} value={undefined} />
        <StatTile label="Payments to verify" icon={ShieldCheck} value={undefined} />
        <StatTile label="Visits today" icon={CalendarClock} value={undefined} />
        <StatTile label="Overdue fees" icon={AlarmClock} value={undefined} />
        <StatTile label="New messages" icon={Mail} value={undefined} className={LAST_TILE} />
      </div>
      <div className={PANEL_GRID}>
        <PanelSkeleton lines={8} />
        <PanelSkeleton lines={6} />
      </div>
      <div className={PANEL_GRID}>
        <PanelSkeleton lines={6} />
        <PanelSkeleton lines={6} />
      </div>
    </>
  );
}

function Loaded({ data }: { data: AdminDashboard }) {
  return (
    <>
      <Queues data={data} />
      <div className={PANEL_GRID}>
        <FeesPanel months={data.fees} />
        <AttendancePanel attendance={data.attendance} />
      </div>
      <div className={PANEL_GRID}>
        <StudentsPanel students={data.students} />
        <ActivityPanel activity={data.activity} />
      </div>
    </>
  );
}

// ---------- What is waiting ----------

// What today's visits come to, in words: "2 still on, 1 to confirm".
function visitsDetail(visits: AdminDashboard['queues']['appointmentsToday']): string {
  if (visits.total === 0) return 'None booked';
  const parts = [`${formatNumber(visits.active)} still on`];
  if (visits.toConfirm > 0) parts.push(`${formatNumber(visits.toConfirm)} to confirm`);
  return parts.join(', ');
}

// Each tile opens the list it counts, already filtered to the same rows.
function Queues({ data }: { data: AdminDashboard }) {
  const { queues, today } = data;
  return (
    <div className={TILE_GRID}>
      <StatTile
        label="Registrations to answer"
        icon={ClipboardList}
        value={formatNumber(queues.registrations)}
        detail={queues.registrations === 0 ? 'All answered' : 'Waiting for your answer'}
        to="/admin/registrations"
      />
      <StatTile
        label="Payments to verify"
        icon={ShieldCheck}
        value={formatNumber(queues.payments)}
        detail={queues.payments === 0 ? 'Nothing to check' : 'Check them against your bank'}
        to="/admin/fees?tab=verify"
      />
      <StatTile
        label="Visits today"
        icon={CalendarClock}
        value={formatNumber(queues.appointmentsToday.total)}
        detail={visitsDetail(queues.appointmentsToday)}
        to={`/admin/appointments?date=${today}`}
      />
      <StatTile
        label="Overdue fees"
        icon={AlarmClock}
        value={formatNumber(queues.overdue.count)}
        detail={queues.overdue.count === 0 ? 'None overdue' : formatInr(queues.overdue.amount)}
        to="/admin/fees?show=overdue"
      />
      <StatTile
        label="New messages"
        icon={Mail}
        value={formatNumber(queues.messages)}
        detail={queues.messages === 0 ? 'All answered' : 'From the website'}
        to="/admin/messages?status=new"
        className={LAST_TILE}
      />
    </div>
  );
}

// ---------- Fees ----------

function FeesPanel({ months }: { months: AdminDashboard['fees'] }) {
  const collected = months.reduce((sum, month) => sum + month.collected, 0);
  const outstanding = months.reduce((sum, month) => sum + month.outstanding, 0);
  const anyFees = months.some((month) => month.billed > 0);

  return (
    <DashboardPanel
      icon={IndianRupee}
      title="Fees"
      note={`The last ${months.length} months, every branch`}
      more={{ label: 'Month by month', to: '/admin/fees?tab=months' }}
    >
      {anyFees ? (
        <>
          <dl className="flex flex-wrap gap-x-8 gap-y-3">
            <div>
              <dt className="text-sm text-ink-muted">Collected</dt>
              <dd className="font-display text-heading font-semibold text-ink tabular-nums">
                {formatInrWhole(collected)}
              </dd>
            </div>
            <div>
              <dt className="text-sm text-ink-muted">Still open</dt>
              <dd className="font-display text-heading font-semibold text-ink tabular-nums">
                {formatInrWhole(outstanding)}
              </dd>
            </div>
          </dl>
          <FeeMonthsChart months={months} />
        </>
      ) : (
        <EmptyState
          icon={IndianRupee}
          title="No fees in these months"
          description="Once you send fee reminders, each month shows here with what has come in."
          action={<ButtonLink to="/admin/fees/remind">Send a fee reminder</ButtonLink>}
          className="py-8"
        />
      )}
    </DashboardPanel>
  );
}

// ---------- Attendance ----------

// One branch's figure as a number and a meter. The number carries the meaning; the
// meter repeats it, so the branches can be compared at a glance.
function BranchMeter({ percent }: { percent: number | null }) {
  const share = percent === null ? 0 : Math.max(0, Math.min(100, percent)) / 100;
  return (
    <div aria-hidden="true" className="h-2 overflow-hidden rounded-sm bg-surface-sunken">
      {/* Full width and scaled, so only transform changes when the figure does. */}
      <div
        className="h-full origin-left rounded-r-sm bg-brand transition-transform duration-300 ease-out-expo"
        style={{ transform: `scaleX(${share})` }}
      />
    </div>
  );
}

function AttendancePanel({ attendance }: { attendance: AdminDashboard['attendance'] }) {
  const nothingMarked = attendance.overall.percent === null;

  return (
    <DashboardPanel
      icon={CalendarCheck}
      title="Attendance this month"
      note={`${formatDate(attendance.from)} to ${formatDate(attendance.to)}`}
      more={{ label: 'Reports', to: '/admin/attendance?tab=reports' }}
    >
      {nothingMarked ? (
        <EmptyState
          icon={CalendarCheck}
          title="Nothing marked this month"
          description="Mark a class and each branch's attendance shows here."
          action={<ButtonLink to="/admin/attendance">Mark attendance</ButtonLink>}
          className="py-8"
        />
      ) : (
        <>
          <p className="flex flex-wrap items-baseline gap-x-3">
            <span className="font-display text-title font-semibold text-ink tabular-nums">
              {formatPercent(attendance.overall.percent)}
            </span>
            <span className="text-sm text-ink-muted">across every branch</span>
          </p>
          <ul aria-label="Attendance of each branch this month" className="grid gap-4">
            {attendance.branches.map((branch) => (
              <li key={branch.branchId} className="grid gap-1.5">
                <p className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate text-ink">{branch.branchName}</span>
                  <span className="shrink-0 font-medium text-ink tabular-nums">
                    {branch.percent === null ? (
                      <span className="font-normal text-ink-muted">Nothing marked</span>
                    ) : (
                      formatPercent(branch.percent)
                    )}
                  </span>
                </p>
                <BranchMeter percent={branch.percent} />
              </li>
            ))}
          </ul>
        </>
      )}
    </DashboardPanel>
  );
}

// ---------- Students ----------

const studentCount = (count: number): string =>
  count === 1 ? '1 student' : `${formatNumber(count)} students`;

function StudentsPanel({ students }: { students: AdminDashboard['students'] }) {
  const most = Math.max(1, ...students.branches.map((branch) => branch.students));

  return (
    <DashboardPanel
      icon={GraduationCap}
      title="Students"
      note={`${studentCount(students.total)} with an active login`}
      more={{ label: 'All students', to: '/admin/students' }}
    >
      {students.branches.length === 0 ? (
        <EmptyState
          icon={Building2}
          title="No branches yet"
          description="Add a branch and its students show here."
          action={<ButtonLink to="/admin/branches/new">Add a branch</ButtonLink>}
          className="py-8"
        />
      ) : (
        <ul aria-label="Students in each branch" className="grid gap-1">
          {students.branches.map((branch) => (
            <li key={branch.branchId}>
              {/* Opens the student list, filtered to this branch. */}
              <Link
                to={`/admin/students?branch=${branch.branchId}`}
                className="-mx-2 grid gap-1.5 rounded-control px-2 py-2 transition-colors duration-150 hover:bg-brand/10"
              >
                <span className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="min-w-0 truncate text-ink">
                    {branch.branchName}
                    <span className="text-ink-muted">, {branch.city}</span>
                  </span>
                  <span className="shrink-0 font-medium text-ink tabular-nums">
                    {studentCount(branch.students)}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="block h-2 overflow-hidden rounded-sm bg-surface-sunken"
                >
                  <span
                    className="block h-full origin-left rounded-r-sm bg-brand transition-transform duration-300 ease-out-expo"
                    style={{ transform: `scaleX(${branch.students / most})` }}
                  />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </DashboardPanel>
  );
}

// ---------- Recent activity ----------

function ActivityPanel({ activity }: { activity: AdminDashboard['activity'] }) {
  return (
    <DashboardPanel icon={History} title="Recent activity">
      {activity.length === 0 ? (
        <EmptyState
          icon={History}
          title="Nothing yet"
          description="Changes you make in the admin portal are recorded here."
          className="py-8"
        />
      ) : (
        <ol className="grid gap-4">
          {activity.map((entry) => (
            <li key={entry.id} className="border-l-2 border-brand/40 pl-4">
              <p className="text-sm leading-6 break-words text-ink">{entry.summary}</p>
              <p className="text-xs text-ink-muted">
                <time dateTime={entry.at}>{formatDateTime(entry.at)}</time>
                {entry.actorName ? ` · ${entry.actorName}` : ' · System'}
              </p>
            </li>
          ))}
        </ol>
      )}
    </DashboardPanel>
  );
}
