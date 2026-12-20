import {
  CalendarCheck,
  CalendarDays,
  CalendarX,
  CircleCheck,
  List,
  Phone,
  Save,
  UserX,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router';
import type { AdminAppointment, AppointmentStatus } from '@study-shack/shared';
import {
  Button,
  ChoiceChips,
  DataTable,
  Drawer,
  Notice,
  Pagination,
  Select,
  Textarea,
  toast,
  type ChipOption,
  type Column,
  type SelectOption,
} from '../../../components/ui/index.ts';
import {
  APPOINTMENT_PAGE_SIZE,
  useAdminAppointments,
  useAppointmentAction,
  type AppointmentAction,
  type AppointmentSearch,
} from '../../../features/appointments/appointment-queries.ts';
import {
  APPOINTMENT_STATUS,
  AppointmentStatusBadge,
  PURPOSE_LABELS,
  RELATION_LABELS,
} from '../../../features/appointments/appointment-status.tsx';
import { CancelDialog } from '../../../features/appointments/cancel-dialog.tsx';
import { useAdminBranches } from '../../../features/branches/admin-branch-queries.ts';
import { ApiError } from '../../../lib/api-client.ts';
import {
  dateInIst,
  formatDate,
  formatDateTime,
  formatLongDate,
  formatMeeting,
  formatTime,
  parseYmd,
  todayInIst,
} from '../../../lib/dates.ts';
import { formatPhone, telHref } from '../../../lib/format.ts';
import { AppointmentCalendar } from './appointment-calendar.tsx';

type View = 'list' | 'calendar';

const STATUS_FILTERS: ReadonlyArray<ChipOption<AppointmentSearch['status']>> = [
  { value: 'pending', label: 'Waiting' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'completed', label: 'Completed' },
  { value: 'no_show', label: 'Did not attend' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'all', label: 'All' },
];

const VIEWS: ReadonlyArray<ChipOption<View>> = [
  { value: 'list', label: 'List' },
  { value: 'calendar', label: 'Calendar' },
];

// '' cannot be an option's value in Select (it means "nothing chosen"), so "every
// branch" gets a word of its own.
const EVERY_BRANCH = 'every';

const errorText = (error: unknown, fallback: string): string =>
  error instanceof ApiError ? error.message : fallback;

const DONE: Record<AppointmentAction['kind'], string> = {
  confirm: 'Confirmed. The visitor has been emailed.',
  cancel: 'Cancelled. The visitor has been emailed.',
  complete: 'Marked as completed',
  'no-show': 'Marked as not attended',
  note: 'Note saved',
};

// One booking, opened in a drawer: who is coming and why, and what the admin can do next.
function AppointmentDetail({
  appointment,
  onChange,
}: {
  appointment: AdminAppointment;
  onChange: (next: AdminAppointment) => void;
}) {
  const action = useAppointmentAction(appointment.id);
  const [note, setNote] = useState(appointment.adminNote);
  const [problem, setProblem] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [cancelProblem, setCancelProblem] = useState<string | null>(null);
  // Read once when the drawer opens: "has the meeting time come?" decides which
  // buttons show, and the server checks again when one is pressed.
  const [openedAt] = useState(() => Date.now());

  const { status, visitor, branch } = appointment;
  const active = status === 'pending' || status === 'confirmed';
  const started = new Date(appointment.startAt).getTime() <= openedAt;
  const busy = (kind: AppointmentAction['kind']): boolean =>
    action.isPending && action.variables?.kind === kind;

  const run = (next: AppointmentAction): void => {
    setProblem(null);
    action.mutate(next, {
      onSuccess: (saved) => {
        onChange(saved);
        toast.success(DONE[next.kind]);
      },
      onError: (error) => setProblem(errorText(error, 'The change could not be saved.')),
    });
  };

  const cancel = (reason: string): void => {
    setCancelProblem(null);
    action.mutate(
      { kind: 'cancel', reason },
      {
        onSuccess: (saved) => {
          setCancelling(false);
          onChange(saved);
          toast.success(DONE.cancel);
        },
        onError: (error) =>
          setCancelProblem(errorText(error, 'The booking could not be cancelled.')),
      },
    );
  };

  return (
    <div className="grid gap-6">
      {problem ? <Notice tone="danger">{problem}</Notice> : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <AppointmentStatusBadge status={status} />
        <span className="text-sm text-ink-muted">
          Requested {formatDateTime(appointment.createdAt)}
        </span>
      </div>

      <section aria-label="When and where" className="glass rounded-control p-4">
        <p className="font-medium text-ink">{formatMeeting(appointment.startAt)}</p>
        <p className="mt-1 text-sm text-ink-muted">
          Until {formatTime(appointment.endAt)}
          {branch ? `, at ${branch.name}, ${branch.city}` : ', at a branch that has been deleted'}
        </p>
      </section>

      <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-5 gap-y-2.5 text-sm">
        <dt className="text-ink-muted">Visitor</dt>
        <dd className="text-ink">
          {visitor.name} ({RELATION_LABELS[visitor.relation]})
        </dd>
        <dt className="text-ink-muted">Phone</dt>
        <dd>
          <a
            href={telHref(visitor.phone)}
            className="inline-flex items-center gap-1.5 rounded-sm text-ink underline-offset-4 hover:underline"
          >
            <Phone aria-hidden="true" className="size-4 text-brand" strokeWidth={1.5} />
            {formatPhone(visitor.phone)}
          </a>
        </dd>
        <dt className="text-ink-muted">Email</dt>
        <dd className="min-w-0">
          <a
            href={`mailto:${visitor.email}`}
            className="rounded-sm break-all text-ink underline-offset-4 hover:underline"
          >
            {visitor.email}
          </a>
        </dd>
        {visitor.board || visitor.classLevel ? (
          <>
            <dt className="text-ink-muted">Student</dt>
            <dd className="text-ink">
              {[visitor.classLevel ? `Class ${visitor.classLevel}` : '', visitor.board]
                .filter(Boolean)
                .join(', ')}
            </dd>
          </>
        ) : null}
        {appointment.student ? (
          <>
            <dt className="text-ink-muted">Booked by</dt>
            <dd className="text-ink">
              {appointment.student.name} (student login {appointment.student.username})
            </dd>
          </>
        ) : null}
        <dt className="text-ink-muted">About</dt>
        <dd className="text-ink">{PURPOSE_LABELS[appointment.purpose]}</dd>
      </dl>

      {appointment.message ? (
        <section aria-label="Their message" className="rounded-control border border-line p-4">
          <p className="text-sm leading-7 whitespace-pre-line text-ink-muted">
            {appointment.message}
          </p>
        </section>
      ) : null}

      {status === 'cancelled' ? (
        <Notice
          tone="info"
          title={
            appointment.cancelledBy === 'admin'
              ? 'You cancelled this'
              : 'The visitor cancelled this'
          }
        >
          {appointment.cancelReason ?? 'No reason was given.'}
        </Notice>
      ) : null}

      {active ? (
        <div className="grid gap-3">
          <div className="flex flex-wrap gap-3">
            {status === 'pending' ? (
              <Button
                loading={busy('confirm')}
                onClick={() => run({ kind: 'confirm' })}
                leftIcon={<CalendarCheck aria-hidden="true" className="size-5" strokeWidth={1.5} />}
              >
                Confirm
              </Button>
            ) : null}
            {status === 'confirmed' && started ? (
              <>
                <Button
                  loading={busy('complete')}
                  onClick={() => run({ kind: 'complete' })}
                  leftIcon={<CircleCheck aria-hidden="true" className="size-5" strokeWidth={1.5} />}
                >
                  Completed
                </Button>
                <Button
                  variant="secondary"
                  loading={busy('no-show')}
                  onClick={() => run({ kind: 'no-show' })}
                  leftIcon={<UserX aria-hidden="true" className="size-5" strokeWidth={1.5} />}
                >
                  Did not attend
                </Button>
              </>
            ) : null}
            <Button
              variant="danger"
              onClick={() => {
                setCancelProblem(null);
                setCancelling(true);
              }}
              leftIcon={<CalendarX aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            >
              Cancel booking
            </Button>
          </div>
          <p className="text-sm leading-6 text-ink-muted">
            {status === 'pending'
              ? 'Confirming emails the visitor. A reminder goes out a day before the meeting.'
              : started
                ? 'The meeting time has come. Mark how it went.'
                : 'Once the meeting time has come, you can mark it as completed or not attended.'}
          </p>
        </div>
      ) : null}

      <div className="grid gap-3 border-t border-line pt-5">
        <Textarea
          label="Private note"
          rows={3}
          maxLength={2000}
          hint="Only you see this"
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
        />
        <Button
          variant="secondary"
          disabled={note.trim() === appointment.adminNote}
          loading={busy('note')}
          onClick={() => run({ kind: 'note', adminNote: note })}
          leftIcon={<Save aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          className="justify-self-start"
        >
          Save note
        </Button>
      </div>

      <CancelDialog
        open={cancelling}
        onClose={() => setCancelling(false)}
        startAt={appointment.startAt}
        reasonRequired
        reasonHint={`${visitor.name} reads this in the email`}
        pending={busy('cancel')}
        problem={cancelProblem}
        onConfirm={cancel}
      />
    </div>
  );
}

function captionFor(search: AppointmentSearch): string {
  const what =
    search.status === 'all'
      ? 'All appointments'
      : `Appointments: ${APPOINTMENT_STATUS[search.status].label.toLowerCase()}`;
  return search.date ? `${what}, on ${formatDate(search.date)}` : what;
}

// The admin's Appointments screen: every visit booked with the teacher, at every branch.
export function AdminAppointmentsPage() {
  const [view, setView] = useState<View>('list');
  // The dashboard's "Visits today" tile opens this list with "?date=2026-12-08": every
  // booking of that day, whatever its status. The address is read once, as the list opens.
  const [params] = useSearchParams();
  const [search, setSearch] = useState<AppointmentSearch>(() => {
    const date = params.get('date') ?? '';
    return parseYmd(date)
      ? { status: 'all', branchId: '', date, page: 1 }
      : { status: 'pending', branchId: '', date: '', page: 1 };
  });
  const [month, setMonth] = useState(() => todayInIst());
  const [open, setOpen] = useState<AdminAppointment | null>(null);

  const appointments = useAdminAppointments(search);
  const branches = useAdminBranches({ q: '', page: 1 });
  const total = appointments.data?.meta.total ?? 0;

  const branchOptions: SelectOption[] = [
    { value: EVERY_BRANCH, label: 'Every branch' },
    ...(branches.data?.items ?? []).map((branch) => ({
      value: branch.id,
      label: `${branch.name}, ${branch.address.city}`,
    })),
  ];

  const showStatus = (status: AppointmentStatus | 'all'): void =>
    setSearch((current) => ({ ...current, status, page: 1 }));
  const pickDay = (date: string): void => {
    // A day on the calendar holds bookings of every status, so the list shows them all.
    setSearch((current) => ({ ...current, date, status: 'all', page: 1 }));
    setView('list');
  };

  const columns: ReadonlyArray<Column<AdminAppointment>> = [
    {
      id: 'when',
      header: 'When',
      primary: true,
      cell: (appointment) => (
        <span className="block">
          <span className="block font-medium text-ink">{formatTime(appointment.startAt)}</span>
          <span className="block text-sm text-ink-muted">
            {formatLongDate(dateInIst(appointment.startAt))}
          </span>
        </span>
      ),
    },
    {
      id: 'visitor',
      header: 'Visitor',
      cell: (appointment) => (
        <span className="block min-w-0">
          <span className="block text-ink">{appointment.visitor.name}</span>
          <span className="block text-sm text-ink-muted">
            {formatPhone(appointment.visitor.phone)}
          </span>
        </span>
      ),
    },
    {
      id: 'branch',
      header: 'Branch',
      cell: (appointment) => appointment.branch?.name ?? 'Deleted branch',
    },
    {
      id: 'purpose',
      header: 'About',
      cell: (appointment) => PURPOSE_LABELS[appointment.purpose],
    },
    {
      id: 'status',
      header: 'Status',
      cell: (appointment) => <AppointmentStatusBadge status={appointment.status} />,
    },
    {
      id: 'actions',
      header: 'Actions',
      align: 'right',
      cell: (appointment) => (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setOpen(appointment)}
          leftIcon={<CalendarDays aria-hidden="true" className="size-4" strokeWidth={1.5} />}
        >
          Open
          <span className="sr-only">the booking for {appointment.visitor.name}</span>
        </Button>
      ),
    },
  ];

  const filtered = search.status !== 'all' || search.branchId !== '' || search.date !== '';

  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-title font-semibold text-ink">Appointments</h2>
          <p className="mt-1 text-ink-muted">
            Visits booked with you from the website. Confirm each request so the visitor knows to
            come.
          </p>
        </div>
        <ChoiceChips label="View" options={VIEWS} value={view} onChange={setView} />
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-end">
        {view === 'list' ? (
          <ChoiceChips
            label="Show"
            options={STATUS_FILTERS}
            value={search.status}
            onChange={showStatus}
          />
        ) : (
          <p className="text-sm leading-6 text-ink-muted">
            <List aria-hidden="true" className="mr-1.5 inline size-4" strokeWidth={1.5} />
            Press a day to list its bookings.
          </p>
        )}
        <Select
          label="Branch"
          value={search.branchId === '' ? EVERY_BRANCH : search.branchId}
          onChange={(value) =>
            setSearch((current) => ({
              ...current,
              branchId: value === EVERY_BRANCH ? '' : value,
              page: 1,
            }))
          }
          options={branchOptions}
        />
      </div>

      {view === 'calendar' ? (
        <AppointmentCalendar
          month={month}
          onMonthChange={setMonth}
          branchId={search.branchId}
          onPickDay={pickDay}
        />
      ) : (
        <>
          {search.date ? (
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm font-medium text-ink">
                Showing {formatLongDate(search.date)} only
              </p>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setSearch((current) => ({ ...current, date: '', page: 1 }))}
                leftIcon={<X aria-hidden="true" className="size-4" strokeWidth={1.5} />}
              >
                Show every day
              </Button>
            </div>
          ) : null}

          <DataTable
            caption={captionFor(search)}
            columns={columns}
            rows={appointments.data?.items}
            getRowId={(appointment) => appointment.id}
            isLoading={appointments.isPending}
            error={
              appointments.isError
                ? errorText(appointments.error, 'The appointments could not load.')
                : null
            }
            onRetry={() => void appointments.refetch()}
            empty={
              search.status === 'pending' && !search.date && !search.branchId
                ? {
                    icon: CalendarCheck,
                    title: 'Nothing is waiting for you',
                    description:
                      'New requests from the Book a visit page appear here, and are emailed to you.',
                    action: (
                      <Button variant="secondary" onClick={() => showStatus('all')}>
                        Show all appointments
                      </Button>
                    ),
                  }
                : filtered
                  ? {
                      icon: CalendarDays,
                      title: 'No appointments match',
                      description: 'Try another status, branch or day.',
                      action: (
                        <Button
                          variant="secondary"
                          onClick={() =>
                            setSearch({ status: 'all', branchId: '', date: '', page: 1 })
                          }
                        >
                          Show all appointments
                        </Button>
                      ),
                    }
                  : {
                      icon: CalendarDays,
                      title: 'No appointments yet',
                      description:
                        'Set your meeting hours on each branch, and visitors can book from the website.',
                    }
            }
          />

          {total > APPOINTMENT_PAGE_SIZE ? (
            <Pagination
              page={search.page}
              limit={APPOINTMENT_PAGE_SIZE}
              total={total}
              onPageChange={(page) => setSearch((current) => ({ ...current, page }))}
            />
          ) : null}
        </>
      )}

      <Drawer
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open ? `Booking for ${open.visitor.name}` : 'Booking'}
      >
        {/* The key gives each booking its own note box. */}
        {open ? <AppointmentDetail key={open.id} appointment={open} onChange={setOpen} /> : null}
      </Drawer>
    </div>
  );
}
