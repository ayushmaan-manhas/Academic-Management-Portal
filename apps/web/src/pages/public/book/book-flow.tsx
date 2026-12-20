import { zodResolver } from '@hookform/resolvers/zod';
import {
  CalendarClock,
  CalendarOff,
  CalendarPlus,
  Clock,
  MapPin,
  MapPinOff,
  WifiOff,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useSearchParams } from 'react-router';
import {
  appointmentBookingSchema,
  type AppointmentBooked,
  type AppointmentBookingFormValues,
  type AppointmentBookingInput,
  type PublicBranch,
} from '@study-shack/shared';
import {
  Button,
  ButtonLink,
  Card,
  ChoiceChips,
  EmptyState,
  Input,
  Notice,
  Select,
  Skeleton,
  SkeletonGroup,
  Stepper,
  Textarea,
  type ChipOption,
  type SelectOption,
} from '../../../components/ui/index.ts';
import {
  useBookAppointment,
  useBranchSlots,
} from '../../../features/appointments/appointment-queries.ts';
import {
  PURPOSE_LABELS,
  RELATION_LABELS,
} from '../../../features/appointments/appointment-status.tsx';
import { DateStrip } from '../../../features/appointments/date-strip.tsx';
import { SlotChips } from '../../../features/appointments/slot-chips.tsx';
import { useAuth } from '../../../features/auth/auth-store.ts';
import { addressLine, useBranches } from '../../../features/branches/branch-queries.ts';
import { ApiError, applyFieldErrors } from '../../../lib/api-client.ts';
import { formatLongDate, formatMeeting, formatTime } from '../../../lib/dates.ts';
import { StatusFigure } from '../../auth/status-figure.tsx';
import { BookFlowSkeleton } from './book-flow-skeleton.tsx';

const FIELDS = [
  'branchId',
  'startAt',
  'visitor.name',
  'visitor.relation',
  'visitor.phone',
  'visitor.email',
  'visitor.board',
  'visitor.classLevel',
  'purpose',
  'message',
] as const;
const MESSAGE_LIMIT = 1000;
const STEPS = ['Branch', 'Day and time', 'Your details'];

type Relation = AppointmentBookingInput['visitor']['relation'];
type Purpose = AppointmentBookingInput['purpose'];

const RELATIONS: ReadonlyArray<ChipOption<Relation>> = [
  { value: 'parent', label: RELATION_LABELS.parent },
  { value: 'student', label: RELATION_LABELS.student },
];
const PURPOSES: ReadonlyArray<SelectOption<Purpose>> = [
  { value: 'admission', label: PURPOSE_LABELS.admission },
  { value: 'fees', label: PURPOSE_LABELS.fees },
  { value: 'progress', label: PURPOSE_LABELS.progress },
  { value: 'other', label: PURPOSE_LABELS.other },
];

// One numbered part of the booking: "1 Choose a branch".
function Step({
  number,
  title,
  hint,
  children,
}: {
  number: number;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={`book-step-${number}`} className="grid gap-4">
      <div className="flex items-start gap-3">
        <span
          aria-hidden="true"
          className="glass grid size-9 shrink-0 place-items-center rounded-full font-display text-sm font-medium text-brand"
        >
          {number}
        </span>
        <div className="min-w-0">
          <h2 id={`book-step-${number}`} className="font-display text-heading font-medium text-ink">
            {title}
          </h2>
          {hint ? <p className="mt-0.5 text-sm text-ink-muted">{hint}</p> : null}
        </div>
      </div>
      {children}
    </section>
  );
}

// Shown once the request is in: what happens next, and how to change it.
function Booked({
  booking,
  asStudent,
  onAnother,
}: {
  booking: AppointmentBooked;
  asStudent: boolean;
  onAnother: () => void;
}) {
  const panel = useRef<HTMLDivElement>(null);

  // The form was long and this panel is short, so the page would be left looking at
  // the space below it. Bring the panel into view when it appears.
  useEffect(() => {
    panel.current?.scrollIntoView({ block: 'center' });
  }, []);

  return (
    <Card className="mx-auto max-w-2xl">
      <div ref={panel} role="status" className="grid justify-items-center gap-4 py-6 text-center">
        <StatusFigure kind="calendar" />
        <h2 className="font-display text-heading font-medium text-ink">
          Thank you, {booking.visitor.name}. Your request is with the teacher.
        </h2>
        <p className="max-w-md leading-7 text-ink-muted">
          We are holding{' '}
          <span className="font-medium text-ink">{formatMeeting(booking.startAt)}</span>
          {booking.branch ? (
            <>
              {' '}
              at <span className="font-medium text-ink">{booking.branch.name}</span>
            </>
          ) : null}{' '}
          for you. The teacher will confirm it, and an email will reach{' '}
          <span className="font-medium text-ink">{booking.visitor.email}</span> when that happens.
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-3">
          <ButtonLink
            to={asStudent ? '/student/appointments' : `/appointments/manage/${booking.manageToken}`}
          >
            View or cancel this booking
          </ButtonLink>
          <Button variant="secondary" onClick={onAnother}>
            Book another time
          </Button>
        </div>
        <p className="max-w-md text-sm leading-6 text-ink-muted">
          The email we just sent has a private link to this booking. If it does not arrive, look in
          the spam folder.
        </p>
      </div>
    </Card>
  );
}

// What the visitor has chosen so far, beside the form.
function Summary({
  branch,
  startAt,
  slotMinutes,
}: {
  branch: PublicBranch | undefined;
  startAt: string;
  slotMinutes: number | undefined;
}) {
  return (
    <Card>
      <h2 className="font-display text-heading font-medium text-ink">Your visit</h2>
      <ul className="mt-4 grid gap-4 text-sm">
        <li className="flex items-start gap-3">
          <MapPin
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-brand"
            strokeWidth={1.5}
          />
          {branch ? (
            <span className="min-w-0">
              <span className="block font-medium text-ink">{branch.name}</span>
              <span className="block leading-6 text-ink-muted">{addressLine(branch)}</span>
            </span>
          ) : (
            <span className="text-ink-muted">No branch chosen yet</span>
          )}
        </li>
        <li className="flex items-start gap-3">
          <CalendarClock
            aria-hidden="true"
            className="mt-0.5 size-5 shrink-0 text-brand"
            strokeWidth={1.5}
          />
          {startAt ? (
            <span className="font-medium text-ink">{formatMeeting(startAt)}</span>
          ) : (
            <span className="text-ink-muted">No time chosen yet</span>
          )}
        </li>
        {slotMinutes ? (
          <li className="flex items-start gap-3">
            <Clock
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0 text-brand"
              strokeWidth={1.5}
            />
            <span className="text-ink-muted">About {slotMinutes} minutes, with the teacher</span>
          </li>
        ) : null}
      </ul>
      <p className="mt-5 border-t border-line pt-4 text-sm leading-6 text-ink-muted">
        Times are in India time. The teacher confirms each request, and you can cancel from the link
        in your email.
      </p>
    </Card>
  );
}

// The working part of the Book a visit page: choose a branch, a day and a free time,
// then say who is coming. The page's heading is in book-page.tsx, which loads first.
export function BookFlow() {
  const [params] = useSearchParams();
  const wantedBranch = params.get('branch') ?? '';
  const { user } = useAuth();
  const asStudent = user?.role === 'student';

  const branches = useBranches();
  const book = useBookAppointment(asStudent);
  const [date, setDate] = useState('');
  const [booked, setBooked] = useState<AppointmentBooked | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [slotProblem, setSlotProblem] = useState<string | null>(null);

  const emptyForm: AppointmentBookingFormValues = {
    branchId: '',
    startAt: '',
    visitor: {
      // A signed-in student starts with what their login already knows.
      name: asStudent ? (user.name ?? '') : '',
      relation: asStudent ? 'student' : 'parent',
      phone: '',
      email: asStudent ? (user.email ?? '') : '',
      board: '',
      classLevel: '',
    },
    purpose: 'admission',
    message: '',
    website: '',
  };

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    setValue,
    watch,
    formState: { errors, isSubmitting, dirtyFields },
  } = useForm<AppointmentBookingFormValues, unknown, AppointmentBookingInput>({
    resolver: zodResolver(appointmentBookingSchema),
    defaultValues: emptyForm,
  });

  const branchId = watch('branchId');
  const startAt = watch('startAt');
  const messageLength = (watch('message') ?? '').length;
  const branch = branches.data?.find((entry) => entry.id === branchId);
  const slots = useBranchSlots(branchId);

  // Arriving from a branch page, that branch is chosen already. The link may carry the
  // branch's id or its web address, and anything that is not a real branch is ignored.
  useEffect(() => {
    if (!wantedBranch || dirtyFields.branchId || branchId) return;
    const match = branches.data?.find(
      (entry) => entry.id === wantedBranch || entry.slug === wantedBranch,
    );
    if (match) setValue('branchId', match.id);
  }, [wantedBranch, branches.data, dirtyFields.branchId, branchId, setValue]);

  const days = slots.data?.days ?? [];
  const firstFreeDay = days.find((day) => day.slots.length > 0)?.date ?? '';
  // The chosen day, or the first day with a free time until one is chosen.
  const activeDate = days.some((day) => day.date === date && day.slots.length > 0)
    ? date
    : firstFreeDay;
  const daySlots = days.find((day) => day.date === activeDate)?.slots ?? [];

  // Someone else may take the chosen time while the form is being filled in. When the
  // list of free times no longer has it, the choice is cleared and the visitor is told.
  const chosenIsGone =
    startAt !== '' &&
    slots.isSuccess &&
    !days.some((day) => day.slots.some((slot) => slot.startAt === startAt));
  useEffect(() => {
    if (!chosenIsGone) return;
    setValue('startAt', '');
    setSlotProblem('That time has just been taken. Please choose another.');
  }, [chosenIsGone, setValue]);

  const chooseBranch = (id: string): void => {
    setValue('branchId', id, { shouldDirty: true, shouldValidate: true });
    setValue('startAt', '');
    setDate('');
    setSlotProblem(null);
  };
  const chooseDay = (day: string): void => {
    setDate(day);
    setValue('startAt', '');
    setSlotProblem(null);
  };
  const chooseSlot = (value: string): void => {
    setValue('startAt', value, { shouldDirty: true, shouldValidate: true });
    setSlotProblem(null);
  };

  const onSubmit = handleSubmit(async (values) => {
    setProblem(null);
    setSlotProblem(null);
    try {
      setBooked(await book.mutateAsync(values));
    } catch (error) {
      if (
        error instanceof ApiError &&
        (error.code === 'SLOT_TAKEN' || error.code === 'SLOT_UNAVAILABLE')
      ) {
        // The free times are fetched again by the mutation. The rest of the form stays.
        setValue('startAt', '');
        setSlotProblem(error.message);
        document.getElementById('book-step-2')?.scrollIntoView({ block: 'center' });
        return;
      }
      setProblem(
        applyFieldErrors(error, FIELDS, (field, fieldError) => setError(field, fieldError)),
      );
    }
  });

  const startOver = (): void => {
    setBooked(null);
    setDate('');
    reset({ ...emptyForm, branchId });
  };

  const branchOptions: SelectOption[] = (branches.data ?? []).map((entry) => ({
    value: entry.id,
    label: `${entry.name}, ${entry.address.city}`,
  }));
  const step = branchId === '' ? 0 : startAt === '' ? 1 : 2;

  return (
    <>
      {booked ? (
        <Booked booking={booked} asStudent={asStudent} onAnother={startOver} />
      ) : branches.isPending ? (
        <BookFlowSkeleton label="Loading the branches" />
      ) : branches.isError ? (
        <div className="glass rounded-card">
          <EmptyState
            tone="danger"
            icon={WifiOff}
            title="The branches could not load"
            description="Check your connection and try again."
            action={
              <Button variant="secondary" onClick={() => void branches.refetch()}>
                Try again
              </Button>
            }
          />
        </div>
      ) : branches.data.length === 0 ? (
        <div className="glass rounded-card">
          <EmptyState
            icon={MapPinOff}
            title="Booking opens soon"
            description="Our branches are not listed yet. Send us a message and we will arrange a visit."
            action={<ButtonLink to="/contact">Contact us</ButtonLink>}
          />
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-start">
          <Card>
            <Stepper steps={STEPS} current={step} />

            <form
              onSubmit={(event) => void onSubmit(event)}
              noValidate
              className="mt-8 grid gap-10"
            >
              <Step number={1} title="Choose a branch">
                <Select
                  label="Branch"
                  name="branchId"
                  value={branchId}
                  onChange={chooseBranch}
                  options={branchOptions}
                  error={errors.branchId?.message}
                />
              </Step>

              <Step
                number={2}
                title="Choose a day and a time"
                hint={
                  slots.data
                    ? `Each meeting is about ${slots.data.slotMinutes} minutes. Times are in India time.`
                    : undefined
                }
              >
                {slotProblem ? (
                  <Notice tone="warning" title="Choose another time">
                    {slotProblem}
                  </Notice>
                ) : null}

                {branchId === '' ? (
                  <p className="rounded-control border border-dashed border-line p-5 text-sm text-ink-muted">
                    Choose a branch first to see its free times.
                  </p>
                ) : slots.isPending ? (
                  <SkeletonGroup label="Loading the free times" className="grid gap-3">
                    <Skeleton className="h-24 rounded-control" />
                    <Skeleton className="h-11 w-2/3 rounded-full" />
                  </SkeletonGroup>
                ) : slots.isError ? (
                  <EmptyState
                    tone="danger"
                    icon={WifiOff}
                    title="The free times could not load"
                    description="Check your connection and try again."
                    action={
                      <Button variant="secondary" onClick={() => void slots.refetch()}>
                        Try again
                      </Button>
                    }
                    className="py-8"
                  />
                ) : firstFreeDay === '' ? (
                  <EmptyState
                    icon={CalendarOff}
                    title="No times are open at this branch right now"
                    description="Try another branch, or send us a message and we will find a time."
                    action={
                      <ButtonLink to={`/contact?branch=${branchId}`} variant="secondary">
                        Ask this branch
                      </ButtonLink>
                    }
                    className="py-8"
                  />
                ) : (
                  <>
                    <DateStrip days={days} value={activeDate} onChange={chooseDay} />
                    <div>
                      <p className="mb-3 text-sm font-medium text-ink" aria-live="polite">
                        {formatLongDate(activeDate)}
                      </p>
                      {/* The key replays the chips' entrance when the day changes. They hold
                          no typed text, so remounting them loses nothing. */}
                      <SlotChips
                        key={activeDate}
                        slots={daySlots}
                        value={startAt}
                        onChange={chooseSlot}
                        error={errors.startAt?.message}
                      />
                    </div>
                  </>
                )}
              </Step>

              <Step
                number={3}
                title="Tell us who is coming"
                hint="We use these details only to arrange the visit."
              >
                {problem ? (
                  <Notice tone="danger" title="Your booking was not made">
                    {problem}
                  </Notice>
                ) : null}

                <Input
                  label="Your name"
                  autoComplete="name"
                  error={errors.visitor?.name?.message}
                  {...register('visitor.name')}
                />
                <Controller
                  control={control}
                  name="visitor.relation"
                  render={({ field }) => (
                    <ChoiceChips
                      label="You are the"
                      showLabel
                      options={RELATIONS}
                      value={field.value}
                      onChange={field.onChange}
                    />
                  )}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    label="Phone"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    hint="A 10-digit mobile number"
                    error={errors.visitor?.phone?.message}
                    {...register('visitor.phone')}
                  />
                  <Input
                    label="Email"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    hint="Your confirmation goes here"
                    error={errors.visitor?.email?.message}
                    {...register('visitor.email')}
                  />
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    label="Student's board (optional)"
                    hint="For example CBSE or ICSE"
                    error={errors.visitor?.board?.message}
                    {...register('visitor.board')}
                  />
                  <Input
                    label="Student's class (optional)"
                    hint="For example 9"
                    error={errors.visitor?.classLevel?.message}
                    {...register('visitor.classLevel')}
                  />
                </div>
                <Controller
                  control={control}
                  name="purpose"
                  render={({ field }) => (
                    <Select
                      label="What is the visit about?"
                      name={field.name}
                      value={field.value}
                      onChange={field.onChange}
                      options={PURPOSES}
                      error={errors.purpose?.message}
                    />
                  )}
                />
                <Textarea
                  label="Anything we should know? (optional)"
                  rows={4}
                  maxLength={MESSAGE_LIMIT}
                  hint={`${messageLength} of ${MESSAGE_LIMIT} characters`}
                  error={errors.message?.message}
                  {...register('message')}
                />

                {/* A "honeypot". People never see or reach this field; programs that fill in
                    every field do, and the server quietly drops their booking. */}
                <div aria-hidden="true" className="absolute -left-[9999px] size-px overflow-hidden">
                  <label>
                    Website
                    <input type="text" tabIndex={-1} autoComplete="off" {...register('website')} />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-4">
                  <Button
                    type="submit"
                    size="lg"
                    loading={isSubmitting}
                    leftIcon={
                      <CalendarPlus aria-hidden="true" className="size-5" strokeWidth={1.5} />
                    }
                  >
                    Request this time
                  </Button>
                  {startAt ? (
                    <p className="text-sm text-ink-muted">
                      {formatLongDate(activeDate)}, {formatTime(startAt)}
                    </p>
                  ) : null}
                </div>
              </Step>
            </form>
          </Card>

          <div className="lg:sticky lg:top-28">
            <Summary branch={branch} startAt={startAt} slotMinutes={slots.data?.slotMinutes} />
          </div>
        </div>
      )}
    </>
  );
}
