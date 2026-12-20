import { CalendarPlus, CalendarX, WifiOff } from 'lucide-react';
import { useState } from 'react';
import type { Appointment } from '@study-shack/shared';
import {
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Notice,
  Skeleton,
  SkeletonGroup,
  toast,
} from '../../components/ui/index.ts';
import {
  AppointmentDetails,
  statusSentence,
} from '../../features/appointments/appointment-details.tsx';
import {
  useCancelMyAppointment,
  useMyAppointments,
} from '../../features/appointments/appointment-queries.ts';
import { AppointmentStatusBadge } from '../../features/appointments/appointment-status.tsx';
import { CancelDialog } from '../../features/appointments/cancel-dialog.tsx';
import { ApiError } from '../../lib/api-client.ts';

function BookingCard({
  appointment,
  onCancel,
}: {
  appointment: Appointment;
  onCancel: (appointment: Appointment) => void;
}) {
  return (
    <Card>
      <div className="grid gap-5">
        <div className="grid gap-2">
          <div>
            <AppointmentStatusBadge status={appointment.status} />
          </div>
          <p className="text-sm leading-6 text-ink-muted">{statusSentence(appointment)}</p>
        </div>
        <AppointmentDetails appointment={appointment} />
        {appointment.status === 'cancelled' && appointment.cancelReason ? (
          <Notice tone="info" title="Reason given">
            {appointment.cancelReason}
          </Notice>
        ) : null}
        {appointment.canCancel ? (
          <div className="border-t border-line pt-4">
            <Button
              variant="danger"
              size="sm"
              onClick={() => onCancel(appointment)}
              leftIcon={<CalendarX aria-hidden="true" className="size-4" strokeWidth={1.5} />}
            >
              Cancel this booking
            </Button>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

// The student's meetings with the teacher: the ones to come first, then the earlier ones.
export function StudentAppointmentsPage() {
  const appointments = useMyAppointments();
  const cancel = useCancelMyAppointment();
  // The booking the dialog is about. It is kept after the dialog closes, so the dialog
  // still shows it while it fades out.
  const [asking, setAsking] = useState<Appointment | null>(null);
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const askToCancel = (appointment: Appointment): void => {
    setProblem(null);
    setAsking(appointment);
    setOpen(true);
  };

  const confirmCancel = (reason: string): void => {
    if (!asking) return;
    setProblem(null);
    cancel.mutate(
      { id: asking.id, reason },
      {
        onSuccess: () => {
          setOpen(false);
          toast.success('Your booking is cancelled');
        },
        onError: (error) =>
          setProblem(
            error instanceof ApiError ? error.message : 'The booking could not be cancelled.',
          ),
      },
    );
  };

  const all = appointments.data ?? [];
  const upcoming = all
    .filter((entry) => entry.canCancel)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
  const earlier = all.filter((entry) => !entry.canCancel);

  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-title font-semibold text-ink">Appointments</h2>
          <p className="mt-1 text-ink-muted">Your meetings with the teacher.</p>
        </div>
        <ButtonLink
          to="/book"
          leftIcon={<CalendarPlus aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Book a meeting
        </ButtonLink>
      </header>

      {appointments.isPending ? (
        <SkeletonGroup label="Loading your appointments" className="grid gap-4 md:grid-cols-2">
          <Skeleton className="h-64 rounded-card" />
          <Skeleton className="h-64 rounded-card" />
        </SkeletonGroup>
      ) : appointments.isError ? (
        <Card padded={false}>
          <EmptyState
            tone="danger"
            icon={WifiOff}
            title="Your appointments could not load"
            description="Check your connection and try again."
            action={
              <Button variant="secondary" onClick={() => void appointments.refetch()}>
                Try again
              </Button>
            }
          />
        </Card>
      ) : all.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon={CalendarPlus}
            title="No appointments yet"
            description="Book a time to talk to the teacher about progress, fees or anything else."
            action={<ButtonLink to="/book">Book a meeting</ButtonLink>}
          />
        </Card>
      ) : (
        <>
          <section aria-labelledby="upcoming-title" className="grid gap-4">
            <h3 id="upcoming-title" className="font-display text-heading font-medium text-ink">
              Coming up
            </h3>
            {upcoming.length === 0 ? (
              <p className="rounded-control border border-dashed border-line p-5 text-sm text-ink-muted">
                Nothing is booked right now.
              </p>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {upcoming.map((entry) => (
                  <BookingCard key={entry.id} appointment={entry} onCancel={askToCancel} />
                ))}
              </div>
            )}
          </section>

          {earlier.length > 0 ? (
            <section aria-labelledby="earlier-title" className="grid gap-4">
              <h3 id="earlier-title" className="font-display text-heading font-medium text-ink">
                Earlier
              </h3>
              <div className="grid gap-4 md:grid-cols-2">
                {earlier.map((entry) => (
                  <BookingCard key={entry.id} appointment={entry} onCancel={askToCancel} />
                ))}
              </div>
            </section>
          ) : null}
        </>
      )}

      {/* The key gives each booking an empty reason box. */}
      {asking ? (
        <CancelDialog
          key={asking.id}
          open={open}
          onClose={() => setOpen(false)}
          startAt={asking.startAt}
          reasonHint="The teacher sees this"
          pending={cancel.isPending}
          problem={problem}
          onConfirm={confirmCancel}
        />
      ) : null}
    </div>
  );
}
