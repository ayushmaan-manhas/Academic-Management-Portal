import { CalendarPlus, CalendarX, LinkIcon, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router';
import {
  Button,
  ButtonLink,
  Card,
  Container,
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
  useCancelManagedAppointment,
  useManagedAppointment,
} from '../../features/appointments/appointment-queries.ts';
import { AppointmentStatusBadge } from '../../features/appointments/appointment-status.tsx';
import { CancelDialog } from '../../features/appointments/cancel-dialog.tsx';
import { ApiError } from '../../lib/api-client.ts';

// The page behind the private link in a booking email: see the booking, or cancel it.
// Whoever holds the link can do both, so the page asks for no login.
export function ManageAppointmentPage() {
  const { token = '' } = useParams();
  const query = useManagedAppointment(token);
  const cancel = useCancelManagedAppointment(token);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const confirmCancel = (reason: string): void => {
    setProblem(null);
    cancel.mutate(reason, {
      onSuccess: () => {
        setAsking(false);
        toast.success('Your booking is cancelled');
      },
      onError: (error) =>
        setProblem(
          error instanceof ApiError ? error.message : 'The booking could not be cancelled.',
        ),
    });
  };

  return (
    <Container className="pb-16">
      <div className="mx-auto max-w-2xl py-6 sm:py-10">
        <p className="text-sm font-medium tracking-wider text-brand uppercase">Your booking</p>
        <h1 className="mt-3 font-display text-title font-semibold text-ink">
          Your visit to The Study Shack
        </h1>

        <div className="mt-8">
          {query.isPending ? (
            <SkeletonGroup label="Loading your booking">
              <Skeleton className="h-80 rounded-card" />
            </SkeletonGroup>
          ) : query.isError ? (
            <div className="glass rounded-card">
              {query.error instanceof ApiError &&
              (query.error.status === 404 || query.error.status === 400) ? (
                <EmptyState
                  icon={LinkIcon}
                  title="This link does not open a booking"
                  description="Check that you copied the whole link from the email. You can always book a new time."
                  action={<ButtonLink to="/book">Book a visit</ButtonLink>}
                />
              ) : (
                <EmptyState
                  tone="danger"
                  icon={WifiOff}
                  title="Your booking could not load"
                  description="Check your connection and try again."
                  action={
                    <Button variant="secondary" onClick={() => void query.refetch()}>
                      Try again
                    </Button>
                  }
                />
              )}
            </div>
          ) : (
            <Card>
              <div className="grid gap-6">
                <div className="grid gap-3">
                  <div>
                    <AppointmentStatusBadge status={query.data.status} />
                  </div>
                  <p className="leading-7 text-ink-muted">
                    Hello {query.data.visitor.name}. {statusSentence(query.data)}
                  </p>
                </div>

                <AppointmentDetails appointment={query.data} />

                {query.data.status === 'cancelled' && query.data.cancelReason ? (
                  <Notice tone="info" title="Reason given">
                    {query.data.cancelReason}
                  </Notice>
                ) : null}

                <div className="flex flex-wrap gap-3 border-t border-line pt-5">
                  {query.data.canCancel ? (
                    <Button
                      variant="danger"
                      onClick={() => {
                        setProblem(null);
                        setAsking(true);
                      }}
                      leftIcon={
                        <CalendarX aria-hidden="true" className="size-5" strokeWidth={1.5} />
                      }
                    >
                      Cancel this booking
                    </Button>
                  ) : null}
                  <ButtonLink
                    to={query.data.branch ? `/book?branch=${query.data.branch.id}` : '/book'}
                    variant="secondary"
                    leftIcon={
                      <CalendarPlus aria-hidden="true" className="size-5" strokeWidth={1.5} />
                    }
                  >
                    Book another time
                  </ButtonLink>
                </div>
                {query.data.canCancel ? (
                  <p className="text-sm leading-6 text-ink-muted">
                    To move the visit, cancel this booking and choose a new time.
                  </p>
                ) : null}
              </div>

              <CancelDialog
                open={asking}
                onClose={() => setAsking(false)}
                startAt={query.data.startAt}
                reasonHint="The teacher sees this"
                pending={cancel.isPending}
                problem={problem}
                onConfirm={confirmCancel}
              />
            </Card>
          )}
        </div>
      </div>
    </Container>
  );
}
