import {
  AlarmClock,
  Bell,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  ChartColumn,
  CircleCheck,
  Flame,
  Hourglass,
  MapPin,
  Megaphone,
  Wallet,
} from 'lucide-react';
import { Link } from 'react-router';
import { attendanceMarked, type StudentDashboard } from '@study-shack/shared';
import { Badge, ButtonLink, EmptyState } from '../../components/ui/index.ts';
import { StatTile } from '../../components/ui/stat-tile.tsx';
import { AppointmentStatusBadge } from '../../features/appointments/appointment-status.tsx';
import { AttendanceMonths } from '../../features/attendance/attendance-months.tsx';
import { AttendanceRing } from '../../features/attendance/attendance-ring.tsx';
import { AttendanceCountsRow } from '../../features/attendance/attendance-status.tsx';
import { useAuth } from '../../features/auth/auth-store.ts';
import {
  DashboardError,
  DashboardPanel,
  PanelSkeleton,
} from '../../features/dashboard/dashboard-panel.tsx';
import { useStudentDashboard } from '../../features/dashboard/dashboard-queries.ts';
import { cn } from '../../lib/cn.ts';
import {
  daysBetween,
  formatDate,
  formatMeeting,
  formatTime,
  formatTimeAgo,
  todayInIst,
} from '../../lib/dates.ts';
import { formatInr, formatNumber } from '../../lib/format.ts';
import { PortalGreeting } from '../portal/portal-greeting.tsx';

// The student's home: what to pay, how attendance is going, and what is new.
//
// Every figure comes from one request (GET /me/dashboard), and the server works each one
// out with the same code as the screen it links to, so a number here always matches
// that screen.
export function StudentDashboardPage() {
  const { user } = useAuth();
  const dashboard = useStudentDashboard();
  const branch = dashboard.data?.branch;

  return (
    <div className="grid gap-6">
      <PortalGreeting name={user?.name ?? 'there'}>
        {branch
          ? `You study at The Study Shack, ${branch.name}, ${branch.city}.`
          : 'Your fees, attendance and messages from your teacher are all here.'}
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

// Two cards side by side, and three on a very wide screen. Three across at 1280 px
// leaves each card too narrow for the amount and the countdown.
const TOP_GRID = 'grid gap-6 lg:grid-cols-2 2xl:grid-cols-3';
// The third block: the unread count and the next visit. Under the two cards it lies
// across the row; as the third column it is a stack.
const SIDE_STACK =
  'grid content-start gap-6 lg:col-span-2 lg:grid-cols-2 2xl:col-span-1 2xl:grid-cols-1';
const PANEL_GRID = 'grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]';

function Loading() {
  return (
    <>
      <div className={TOP_GRID}>
        <PanelSkeleton lines={4} />
        <PanelSkeleton lines={4} />
        <div className={SIDE_STACK}>
          <PanelSkeleton lines={1} />
          <PanelSkeleton lines={3} />
        </div>
      </div>
      <div className={PANEL_GRID}>
        <PanelSkeleton lines={8} />
        <PanelSkeleton lines={6} />
      </div>
      <PanelSkeleton lines={4} />
    </>
  );
}

function Loaded({ data }: { data: StudentDashboard }) {
  return (
    <>
      <div className={TOP_GRID}>
        <FeesCard fees={data.fees} />
        <AttendanceCard attendance={data.attendance} />
        <div className={SIDE_STACK}>
          <StatTile
            label="Unread notifications"
            icon={Bell}
            value={formatNumber(data.unread)}
            detail={data.unread === 0 ? 'You have read everything' : 'From your teacher'}
            to="/student/notifications"
          />
          <VisitCard appointment={data.nextAppointment} />
        </div>
      </div>
      <div className={PANEL_GRID}>
        <MonthsPanel months={data.attendance.months} />
        <NewsPanel items={data.notifications} />
      </div>
      <MaterialsPanel items={data.materials} />
    </>
  );
}

// ---------- Fees ----------

// How far away the due date is, as a number and its words: 5 and "days left".
function countdown(dueDate: string): { figure: string; words: string; sentence: string } {
  const days = daysBetween(todayInIst(), dueDate);
  if (days === 0) return { figure: '0', words: 'days left', sentence: 'Due today' };
  if (days === 1) return { figure: '1', words: 'day left', sentence: 'Due tomorrow' };
  if (days > 1) {
    return { figure: formatNumber(days), words: 'days left', sentence: `Due in ${days} days` };
  }
  const late = -days;
  return {
    figure: formatNumber(late),
    words: late === 1 ? 'day late' : 'days late',
    sentence: late === 1 ? 'Overdue by 1 day' : `Overdue by ${late} days`,
  };
}

// The days to the due date in a glowing dial. The words beside it say the same, so the
// glow and the colour are never the only signal.
function CountdownDial({ dueDate, overdue }: { dueDate: string; overdue: boolean }) {
  const { figure, words } = countdown(dueDate);
  return (
    <div aria-hidden="true" className="relative grid size-24 shrink-0 place-items-center">
      <span
        className={cn(
          'absolute inset-1 animate-pulse-ring rounded-full border',
          overdue ? 'border-danger' : 'border-leaf-ink',
        )}
      />
      <span
        className={cn(
          'glass relative grid size-20 place-items-center rounded-full border text-center',
          overdue ? 'border-danger/60' : 'border-leaf-ink/60 shadow-glow-leaf',
        )}
      >
        <span>
          <span className="block font-display text-heading leading-none font-semibold text-ink tabular-nums">
            {figure}
          </span>
          <span className="mt-1 block text-xs leading-none text-ink-muted">{words}</span>
        </span>
      </span>
    </div>
  );
}

const feeCount = (count: number): string => (count === 1 ? '1 fee' : `${count} fees`);

function FeesCard({ fees }: { fees: StudentDashboard['fees'] }) {
  const { summary, next } = fees;

  if (summary.toPay.count === 0 || !next) {
    return (
      <DashboardPanel icon={Wallet} title="Fees" more={{ label: 'Your fees', to: '/student/fees' }}>
        <div className="flex items-start gap-3">
          <CircleCheck
            aria-hidden="true"
            className="mt-0.5 size-6 shrink-0 text-success"
            strokeWidth={1.5}
          />
          <div>
            <p className="font-medium text-ink">Nothing to pay</p>
            <p className="mt-1 text-sm leading-6 text-ink-muted">
              {summary.beingChecked > 0
                ? summary.beingChecked === 1
                  ? 'Your teacher is checking 1 payment you reported.'
                  : `Your teacher is checking ${summary.beingChecked} payments you reported.`
                : 'You are all paid up. A new fee will show here when it is asked for.'}
            </p>
          </div>
        </div>
      </DashboardPanel>
    );
  }

  const due = countdown(next.dueDate);
  return (
    <DashboardPanel icon={Wallet} title="Fees" more={{ label: 'Your fees', to: '/student/fees' }}>
      <div>
        <p className="text-sm text-ink-muted">To pay, {feeCount(summary.toPay.count)}</p>
        <p className="font-display text-title font-semibold break-words text-ink tabular-nums">
          {formatInr(summary.toPay.amount)}
        </p>
      </div>
      <div className="flex items-center gap-4">
        <CountdownDial dueDate={next.dueDate} overdue={next.overdue} />
        <div className="grid min-w-0 gap-2">
          <p className="text-sm leading-6 break-words text-ink">
            <span className="text-ink-muted">Pay first:</span> {next.label},{' '}
            <span className="tabular-nums">{formatInr(next.amount)}</span>
          </p>
          <div>
            <Badge
              tone={next.overdue ? 'danger' : 'neutral'}
              icon={next.overdue ? AlarmClock : Hourglass}
            >
              {due.sentence}
            </Badge>
          </div>
          <p className="text-sm text-ink-muted">Due {formatDate(next.dueDate)}</p>
        </div>
      </div>
      {summary.overdue > 1 || summary.beingChecked > 0 ? (
        <div className="grid gap-1 text-sm text-ink-muted">
          {summary.overdue > 1 ? <p>{feeCount(summary.overdue)} are overdue.</p> : null}
          {summary.beingChecked > 0 ? (
            <p>
              {summary.beingChecked === 1
                ? '1 more payment is being checked.'
                : `${summary.beingChecked} more payments are being checked.`}
            </p>
          ) : null}
        </div>
      ) : null}
      <ButtonLink to={`/student/fees/${next.id}`} fullWidth>
        Pay now
      </ButtonLink>
    </DashboardPanel>
  );
}

// ---------- Attendance ----------

function AttendanceCard({ attendance }: { attendance: StudentDashboard['attendance'] }) {
  const { last30, streak } = attendance;
  const marked = attendanceMarked(last30.counts) > 0;

  return (
    <DashboardPanel
      icon={CalendarCheck}
      title="Attendance"
      note="The last 30 days"
      more={{ label: 'Calendar', to: '/student/attendance' }}
    >
      {/* The ring on top and the counts under it: side by side, a narrow card squeezes
          the counts into a column of single words. */}
      <div className="grid justify-items-center gap-4">
        <AttendanceRing percent={last30.percent} label="Attendance in the last 30 days" />
        {marked ? (
          <AttendanceCountsRow counts={last30.counts} className="justify-center gap-x-4" />
        ) : (
          <p className="text-center text-sm leading-6 text-ink-muted">
            Nothing has been marked in the last 30 days.
          </p>
        )}
        {streak > 0 ? (
          <p className="flex items-center gap-2 text-sm text-ink">
            <Flame aria-hidden="true" className="size-5 shrink-0 text-brand" strokeWidth={1.5} />
            <span>
              <span className="font-medium tabular-nums">
                {streak === 1 ? '1 class' : `${formatNumber(streak)} classes`}
              </span>{' '}
              in a row without an absence
            </span>
          </p>
        ) : null}
      </div>
    </DashboardPanel>
  );
}

function MonthsPanel({ months }: { months: StudentDashboard['attendance']['months'] }) {
  const anyMarks = months.some((month) => attendanceMarked(month.counts) > 0);
  return (
    <DashboardPanel
      icon={ChartColumn}
      title="Attendance, month by month"
      note={`The last ${months.length} months`}
    >
      {anyMarks ? (
        <AttendanceMonths months={months} />
      ) : (
        <EmptyState
          icon={ChartColumn}
          title="No attendance yet"
          description="Once your teacher marks a class, each month shows here."
          className="py-8"
        />
      )}
    </DashboardPanel>
  );
}

// ---------- The next visit ----------

function VisitCard({ appointment }: { appointment: StudentDashboard['nextAppointment'] }) {
  return (
    <DashboardPanel
      icon={CalendarClock}
      title="Next visit"
      more={{ label: 'Appointments', to: '/student/appointments' }}
    >
      {appointment ? (
        <div className="grid gap-3">
          <div>
            <p className="font-medium text-ink">{formatMeeting(appointment.startAt)}</p>
            <p className="text-sm text-ink-muted">
              Until {formatTime(appointment.endAt)}, India time
            </p>
          </div>
          {appointment.branch ? (
            <p className="flex items-start gap-2 text-sm text-ink-muted">
              <MapPin
                aria-hidden="true"
                className="mt-0.5 size-4 shrink-0 text-brand"
                strokeWidth={1.5}
              />
              {appointment.branch.name}, {appointment.branch.city}
            </p>
          ) : null}
          <div>
            <AppointmentStatusBadge status={appointment.status} />
          </div>
        </div>
      ) : (
        <div className="grid justify-items-start gap-3">
          <p className="text-sm leading-6 text-ink-muted">
            No visit is booked. You can book a time to talk to your teacher.
          </p>
          <ButtonLink to="/book" variant="secondary" size="sm">
            Book a meeting
          </ButtonLink>
        </div>
      )}
    </DashboardPanel>
  );
}

// ---------- What is new ----------

const ROW_LINK =
  '-mx-2 flex items-start gap-3 rounded-control px-2 py-2.5 transition-colors duration-150 hover:bg-brand/10';

function NewsPanel({ items }: { items: StudentDashboard['notifications'] }) {
  return (
    <DashboardPanel
      icon={Megaphone}
      title="Latest notifications"
      more={{ label: 'All notifications', to: '/student/notifications' }}
    >
      {items.length === 0 ? (
        <EmptyState
          icon={Megaphone}
          title="No notifications yet"
          description="Messages from your teacher will show here."
          className="py-8"
        />
      ) : (
        <ul className="grid gap-1">
          {items.map((item) => {
            const unread = item.readAt === null;
            return (
              <li key={item.id}>
                <Link to="/student/notifications" className={ROW_LINK}>
                  <span className="min-w-0 flex-1">
                    <span
                      className={cn(
                        'block break-words text-ink',
                        unread ? 'font-medium' : 'font-normal',
                      )}
                    >
                      {item.title}
                    </span>
                    <span className="block text-xs text-ink-muted">
                      <time dateTime={item.createdAt}>{formatTimeAgo(item.createdAt)}</time>
                    </span>
                  </span>
                  {/* An unread one carries the word "New", never colour alone. */}
                  {unread ? (
                    <Badge tone="brand" icon={null}>
                      New
                    </Badge>
                  ) : null}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </DashboardPanel>
  );
}

// What came with a study material post: "2 links, 3 photos".
function attachments(item: StudentDashboard['materials'][number]): string {
  const parts: string[] = [];
  if (item.links > 0) parts.push(item.links === 1 ? '1 link' : `${item.links} links`);
  if (item.photos > 0) parts.push(item.photos === 1 ? '1 photo' : `${item.photos} photos`);
  return parts.join(', ');
}

function MaterialsPanel({ items }: { items: StudentDashboard['materials'] }) {
  return (
    <DashboardPanel
      icon={BookOpen}
      title="Latest study material"
      more={{ label: 'All study material', to: '/student/materials' }}
    >
      {items.length === 0 ? (
        <EmptyState
          icon={BookOpen}
          title="No study material yet"
          description="Notes and links from your teacher will show here."
          className="py-8"
        />
      ) : (
        <ul className="grid gap-1 md:grid-cols-2 md:gap-x-6">
          {items.map((item) => {
            const extras = attachments(item);
            return (
              <li key={item.id}>
                <Link to={`/student/materials/${item.courseId}`} className={ROW_LINK}>
                  <BookOpen
                    aria-hidden="true"
                    className="mt-0.5 size-5 shrink-0 text-brand"
                    strokeWidth={1.5}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium break-words text-ink">{item.title}</span>
                    <span className="block text-sm break-words text-ink-muted">
                      {item.courseName}
                      {extras ? ` · ${extras}` : ''}
                    </span>
                    <span className="block text-xs text-ink-muted">
                      <time dateTime={item.createdAt}>{formatTimeAgo(item.createdAt)}</time>
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </DashboardPanel>
  );
}
