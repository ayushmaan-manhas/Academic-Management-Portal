import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  LoaderCircle,
  Pencil,
  Send,
  X,
  type LucideIcon,
} from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { FormProvider, get, useForm, useFormContext, useWatch } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';
import {
  PARENT_RELATION_LABELS,
  registrationInputSchema,
  usernameSchema,
  type RegistrationFormValues,
  type RegistrationInput,
} from '@study-shack/shared';
import {
  Button,
  ButtonLink,
  Checkbox,
  Input,
  Notice,
  PasswordInput,
  Skeleton,
  SkeletonGroup,
  Stepper,
  type SelectOption,
} from '../../components/ui/index.ts';
import { FieldMessage } from '../../components/ui/field.tsx';
import { PasswordStrength } from '../../components/ui/password-strength.tsx';
import { useBranches } from '../../features/branches/branch-queries.ts';
import { useRegister, useUsernameCheck } from '../../features/students/registration-queries.ts';
import {
  ADDRESS_FIELDS,
  AddressFields,
  BranchField,
  emptyStudentValues,
  PARENT_FIELDS,
  ParentFields,
  STUDENT_FIELDS,
  StudentFields,
} from '../../features/students/student-fields.tsx';
import { ApiError } from '../../lib/api-client.ts';
import { formatDate } from '../../lib/dates.ts';
import { formatPhone } from '../../lib/format.ts';
import { useDebouncedValue } from '../../lib/use-debounced-value.ts';
import { celebrate } from '../../motion/confetti.ts';
import { useReducedMotion } from '../../motion/motion-preference.tsx';
import { duration, ease, spring } from '../../motion/tokens.ts';
import { AuthCard, authLinkClasses } from './auth-card.tsx';
import { StatusFigure } from './status-figure.tsx';

const STEPS = [
  'The student',
  'Parent or guardian',
  'Address and branch',
  'Username and password',
  'Check and send',
] as const;
const REVIEW = STEPS.length - 1;

const LOGIN_FIELDS = ['username', 'password', 'consent'] as const;
// The fields each step asks for. Moving on checks only these.
const STEP_FIELDS = [STUDENT_FIELDS, PARENT_FIELDS, ADDRESS_FIELDS, LOGIN_FIELDS] as const;
type FieldName = (typeof STEP_FIELDS)[number][number];

const stepOfField = (path: string): number => {
  const index = STEP_FIELDS.findIndex((fields) => (fields as ReadonlyArray<string>).includes(path));
  return index === -1 ? REVIEW : index;
};

const isBlank = (value: unknown): boolean => typeof value !== 'string' || value.trim() === '';

// One step's heading and fields. When the step is reached by "Next" or "Back", its
// heading takes the focus, so keyboard and screen-reader users land at its start.
function StepPanel({
  title,
  hint,
  focusOnMount,
  children,
}: {
  title: string;
  hint: string;
  focusOnMount: boolean;
  children: ReactNode;
}) {
  const heading = useRef<HTMLHeadingElement>(null);

  // A layout effect, so the focus moves in the same instant the step appears. A plain
  // effect may run a moment later, and would then take the focus away from a field the
  // person (or a test) had already started typing in.
  useLayoutEffect(() => {
    if (focusOnMount) heading.current?.focus();
    // Only when the step appears, not when the flag changes later.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="grid gap-5">
      <div>
        <h2
          ref={heading}
          tabIndex={-1}
          className="rounded-sm font-display text-lg font-medium text-ink outline-none"
        >
          {title}
        </h2>
        <p className="mt-1 text-sm leading-6 text-ink-muted">{hint}</p>
      </div>
      {children}
    </div>
  );
}

// The username field, which asks the server whether the name is free a moment after
// the typing stops.
function UsernameField({ onTaken }: { onTaken: (taken: boolean) => void }) {
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<RegistrationFormValues>();
  const typed = useWatch({ control, name: 'username' });
  const parsed = usernameSchema.safeParse(typed ?? '');
  const candidate = parsed.success ? parsed.data : null;
  // 400 ms after the last key press. Until then nothing is asked.
  const settled = useDebouncedValue(candidate, 400);
  const check = useUsernameCheck(settled);

  const waiting = candidate !== null && (candidate !== settled || check.isFetching);
  const answer = candidate !== null && candidate === settled && !waiting ? check.data : undefined;
  const taken = answer?.available === false;
  const free = answer?.available === true;

  useEffect(() => {
    onTaken(taken);
  }, [taken, onTaken]);

  let status: { Icon: LucideIcon; tone: string; text: string; spin?: boolean } | null = null;
  if (waiting) {
    status = {
      Icon: LoaderCircle,
      tone: 'text-ink-muted',
      text: 'Checking this username',
      spin: true,
    };
  } else if (free) {
    status = { Icon: Check, tone: 'text-success', text: `“${candidate ?? ''}” is free` };
  } else if (taken) {
    status = { Icon: X, tone: 'text-danger', text: `“${candidate ?? ''}” is already taken` };
  }

  return (
    <div>
      <Input
        label="Username"
        autoComplete="username"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        error={
          errors.username?.message ??
          (taken ? `“${candidate ?? ''}” is already taken. Try another.` : undefined)
        }
        hint={
          free
            ? `“${candidate ?? ''}” is free.`
            : 'Small letters, numbers, dots and underscores. You will sign in with it.'
        }
        trailing={
          status ? (
            <m.span
              key={status.text}
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={spring.press}
              className={`grid size-10 place-items-center ${status.tone}`}
            >
              <status.Icon
                aria-hidden="true"
                className={status.spin ? 'size-5 animate-spin' : 'size-5'}
                strokeWidth={2}
              />
            </m.span>
          ) : undefined
        }
        {...register('username')}
      />
      {/* Read out by screen readers when the answer arrives. */}
      <p role="status" className="sr-only">
        {status?.text ?? ''}
      </p>
    </div>
  );
}

// One line of the review: a label and what was entered.
function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-0.5 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-3">
      <dt className="text-sm text-ink-muted">{label}</dt>
      <dd className="text-sm break-words text-ink">{children}</dd>
    </div>
  );
}

function ReviewGroup({
  title,
  onChange,
  children,
}: {
  title: string;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <section className="rounded-control border border-line bg-surface-sunken/60 p-4">
      <div className="flex items-center justify-between gap-3">
        <h3 className="font-medium text-ink">{title}</h3>
        <Button
          variant="ghost"
          size="sm"
          onClick={onChange}
          leftIcon={<Pencil aria-hidden="true" className="size-4" strokeWidth={1.5} />}
        >
          Change
          <span className="sr-only">: {title}</span>
        </Button>
      </div>
      <dl className="mt-3 grid gap-2">{children}</dl>
    </section>
  );
}

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');

function Review({
  values,
  branchName,
  onChange,
}: {
  values: RegistrationFormValues;
  branchName: string;
  onChange: (step: number) => void;
}) {
  const { address, parent } = values;
  return (
    <div className="grid gap-3">
      <ReviewGroup title="The student" onChange={() => onChange(0)}>
        <Line label="Name">{values.name}</Line>
        <Line label="Date of birth">{formatDate(values.dateOfBirth)}</Line>
        <Line label="School">{values.school}</Line>
        <Line label="Board and class">
          {values.board}, class {values.classLevel}
        </Line>
        {text(values.subjects) ? <Line label="Subjects">{text(values.subjects)}</Line> : null}
        {text(values.phone) ? <Line label="Mobile">{text(values.phone)}</Line> : null}
        {text(values.email) ? <Line label="Email">{text(values.email)}</Line> : null}
      </ReviewGroup>
      <ReviewGroup title="Parent or guardian" onChange={() => onChange(1)}>
        <Line label="Name">
          {parent.name} ({PARENT_RELATION_LABELS[parent.relation]})
        </Line>
        <Line label="Mobile">{formatPhone(parent.phone.replace(/\D/g, ''))}</Line>
        {text(parent.email) ? <Line label="Email">{text(parent.email)}</Line> : null}
      </ReviewGroup>
      <ReviewGroup title="Address and branch" onChange={() => onChange(2)}>
        <Line label="Address">
          {address.line1}, {address.area}, {address.city}, {address.state} {address.pincode}
        </Line>
        <Line label="Branch">{branchName}</Line>
      </ReviewGroup>
      <ReviewGroup title="Username and password" onChange={() => onChange(3)}>
        <Line label="Username">{values.username}</Line>
        <Line label="Password">Hidden. It is the one you chose.</Line>
      </ReviewGroup>
    </div>
  );
}

interface Sent {
  name: string;
  username: string;
}

// Shown once the registration is in: what happens next.
function Registered({ sent }: { sent: Sent }) {
  const reduced = useReducedMotion();

  useEffect(() => {
    if (!reduced) void celebrate();
  }, [reduced]);

  return (
    <AuthCard title="Registration sent">
      <div role="status" className="grid justify-items-center gap-4 text-center">
        <StatusFigure kind="registered" />
        <p className="font-display text-lg font-medium text-ink">
          Thank you. {sent.name}&apos;s registration is with the academy.
        </p>
        <p className="text-sm leading-6 text-ink-muted">
          The teacher looks at every registration. We&apos;ll let you know by email when you&apos;re
          approved, and the login will work from then on.
        </p>
        <p className="rounded-control border border-line bg-surface-sunken/60 px-4 py-3 text-sm text-ink-muted">
          Your username is <span className="font-medium text-ink">{sent.username}</span>. Keep it
          with the password you chose.
        </p>
        <div className="mt-2 flex flex-wrap justify-center gap-3">
          <ButtonLink to="/">Back to the website</ButtonLink>
          <ButtonLink to="/book" variant="secondary">
            Book a visit
          </ButtonLink>
        </div>
      </div>
    </AuthCard>
  );
}

const slide = {
  enter: (direction: number) => ({ x: direction * 48, opacity: 0 }),
  center: { x: 0, opacity: 1 },
  exit: (direction: number) => ({ x: direction * -48, opacity: 0 }),
};

function Wizard({ onSent }: { onSent: (sent: Sent) => void }) {
  const [params] = useSearchParams();
  const wantedBranch = params.get('branch') ?? '';
  const branches = useBranches();
  const send = useRegister();

  const [step, setStep] = useState(0);
  // 1 when moving forwards, -1 when moving back: the steps slide the matching way.
  const [direction, setDirection] = useState(1);
  // False until the first "Next" or "Back": the first step must not steal the focus.
  const [moved, setMoved] = useState(false);
  const [shakeKey, setShakeKey] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const usernameTaken = useRef(false);
  const noteTaken = useCallback((taken: boolean): void => {
    usernameTaken.current = taken;
  }, []);

  const form = useForm<RegistrationFormValues, unknown, RegistrationInput>({
    resolver: zodResolver(registrationInputSchema),
    defaultValues: { ...emptyStudentValues(), username: '', password: '', website: '' },
    // A field is checked when it is left, and again on each change after that.
    mode: 'onTouched',
  });
  const {
    register,
    control,
    handleSubmit,
    trigger,
    getValues,
    setValue,
    setError,
    setFocus,
    formState: { errors, dirtyFields, isSubmitting },
  } = form;

  const password = useWatch({ control, name: 'password' });
  const branchId = useWatch({ control, name: 'branchId' });

  // Arriving from a branch page, that branch is chosen already. The link may carry the
  // branch's id or its web address; anything that is not a real branch is ignored.
  useEffect(() => {
    if (!wantedBranch || dirtyFields.branchId || branchId) return;
    const match = branches.data?.find(
      (entry) => entry.id === wantedBranch || entry.slug === wantedBranch,
    );
    if (match) setValue('branchId', match.id);
  }, [wantedBranch, branches.data, dirtyFields.branchId, branchId, setValue]);

  const branchOptions: SelectOption[] = (branches.data ?? []).map((entry) => ({
    value: entry.id,
    label: `${entry.name}, ${entry.address.city}`,
  }));
  const branchName = branchOptions.find((option) => option.value === branchId)?.label ?? '';

  const go = (next: number): void => {
    setMoved(true);
    setProblem(null);
    setDirection(next > step ? 1 : -1);
    setStep(next);
  };

  const refuse = (): void => setShakeKey((key) => key + 1);

  const next = async (): Promise<void> => {
    const fields = STEP_FIELDS[step];
    if (!fields) return;
    if (!(await trigger(fields, { shouldFocus: true }))) return refuse();

    // The academy answers by email, so one address is needed: the parent's, or the
    // student's own from the first step.
    if (step === 1 && isBlank(getValues('email')) && isBlank(getValues('parent.email'))) {
      setError('parent.email', {
        message: 'Enter an email address here, or the student’s own on the first step.',
      });
      setFocus('parent.email');
      return refuse();
    }
    if (step === 3 && usernameTaken.current) {
      setFocus('username');
      return refuse();
    }
    go(step + 1);
  };

  const submit = handleSubmit(
    async (values) => {
      setProblem(null);
      try {
        await send.mutateAsync(values);
        onSent({ name: values.name, username: values.username });
      } catch (error) {
        if (!(error instanceof ApiError)) {
          setProblem('Something went wrong. Please try again.');
          return;
        }
        // Put each of the server's complaints on its field, and go to the first step
        // that has one.
        let first = REVIEW;
        for (const [path, messages] of Object.entries(error.fields ?? {})) {
          const at = stepOfField(path);
          if (at === REVIEW || !messages[0]) continue;
          setError(path as FieldName, { message: messages[0] });
          first = Math.min(first, at);
        }
        if (first === REVIEW) setProblem(error.message);
        else go(first);
        refuse();
      }
    },
    (invalid) => {
      // Something slipped past the step checks: go to the first step with an error.
      const first = STEP_FIELDS.findIndex((fields) =>
        fields.some((field) => get(invalid, field) !== undefined),
      );
      if (first !== -1) go(first);
      refuse();
    },
  );

  const onSubmit = (event: FormEvent<HTMLFormElement>): void => {
    // Enter in a field means "Next" until the last step.
    if (step < REVIEW) {
      event.preventDefault();
      void next();
    } else {
      void submit(event);
    }
  };

  return (
    <AuthCard
      title="Register as a student"
      description="Five short steps. The academy approves each registration before the login works."
      shakeKey={shakeKey}
      footer={
        <>
          Already registered?{' '}
          <Link to="/sign-in" className={authLinkClasses}>
            Sign in
          </Link>
        </>
      }
    >
      <Stepper steps={STEPS} current={step} compact />

      <FormProvider {...form}>
        <form onSubmit={onSubmit} noValidate className="mt-6 grid gap-6">
          {/* A field people never see. A program that fills it is turned away quietly. */}
          <div aria-hidden="true" className="absolute -left-[9999px] size-px overflow-hidden">
            <label>
              Website
              <input type="text" tabIndex={-1} autoComplete="off" {...register('website')} />
            </label>
          </div>

          {/* The steps slide sideways. overflow-x-clip keeps the slide inside the card. */}
          <div className="overflow-x-clip">
            <AnimatePresence mode="wait" initial={false} custom={direction}>
              <m.div
                key={step}
                custom={direction}
                variants={slide}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: duration.base, ease: ease.outExpo }}
              >
                {step === 0 ? (
                  <StepPanel
                    title="About the student"
                    hint="Who will be coming to class?"
                    focusOnMount={moved}
                  >
                    <StudentFields autoFill />
                  </StepPanel>
                ) : null}

                {step === 1 ? (
                  <StepPanel
                    title="Parent or guardian"
                    hint="The person the academy should call and write to."
                    focusOnMount={moved}
                  >
                    <ParentFields autoFill />
                  </StepPanel>
                ) : null}

                {step === 2 ? (
                  <StepPanel
                    title="Address and branch"
                    hint="Where the student lives, and the branch they will attend."
                    focusOnMount={moved}
                  >
                    <AddressFields autoFill />
                    {branches.isPending ? (
                      <SkeletonGroup label="Loading the branches">
                        <Skeleton className="h-14 rounded-control" />
                      </SkeletonGroup>
                    ) : branches.isError ? (
                      <Notice
                        tone="danger"
                        title="The branches could not load"
                        action={
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void branches.refetch()}
                          >
                            Try again
                          </Button>
                        }
                      >
                        Check your connection. What you have entered is kept.
                      </Notice>
                    ) : (
                      <BranchField
                        options={branchOptions}
                        hint="Not sure which is nearest? Find a center shows them on a map."
                      />
                    )}
                  </StepPanel>
                ) : null}

                {step === 3 ? (
                  <StepPanel
                    title="Username and password"
                    hint="The student and the parent share this one login."
                    focusOnMount={moved}
                  >
                    <UsernameField onTaken={noteTaken} />
                    <div>
                      <PasswordInput
                        label="Password"
                        autoComplete="new-password"
                        error={errors.password?.message}
                        {...register('password')}
                      />
                      <PasswordStrength password={password ?? ''} />
                    </div>
                    <div>
                      <Checkbox
                        label="I agree that The Study Shack may keep these details and contact us about the student’s classes."
                        aria-invalid={errors.consent ? true : undefined}
                        // Checked again on each tick, so the message goes as the box is ticked.
                        {...register('consent', { onChange: () => void trigger('consent') })}
                      />
                      <FieldMessage
                        errorId="register-consent-error"
                        hintId="register-consent-hint"
                        error={
                          errors.consent ? 'Tick the box to agree before you register.' : undefined
                        }
                      />
                    </div>
                  </StepPanel>
                ) : null}

                {step === REVIEW ? (
                  <StepPanel
                    title="Check and send"
                    hint="Read it through once. You can change any part."
                    focusOnMount={moved}
                  >
                    <Review values={getValues()} branchName={branchName} onChange={go} />
                    {problem ? (
                      <Notice tone="danger" title="The registration was not sent">
                        {problem}
                      </Notice>
                    ) : null}
                  </StepPanel>
                ) : null}
              </m.div>
            </AnimatePresence>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {step > 0 ? (
              <Button
                variant="ghost"
                onClick={() => go(step - 1)}
                disabled={isSubmitting}
                leftIcon={<ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />}
              >
                Back
              </Button>
            ) : (
              <span />
            )}
            {step < REVIEW ? (
              <Button
                type="submit"
                size="lg"
                rightIcon={<ArrowRight aria-hidden="true" className="size-5" strokeWidth={1.5} />}
              >
                Next
              </Button>
            ) : (
              <Button
                type="submit"
                size="lg"
                loading={isSubmitting}
                leftIcon={<Send aria-hidden="true" className="size-5" strokeWidth={1.5} />}
              >
                {isSubmitting ? 'Sending' : 'Send registration'}
              </Button>
            )}
          </div>
        </form>
      </FormProvider>
    </AuthCard>
  );
}

// "Register as a student": a five-step form. Each step's answers are kept while moving
// back and forth, because all five steps are one form.
export function RegisterPage() {
  const [sent, setSent] = useState<Sent | null>(null);
  return sent ? <Registered sent={sent} /> : <Wizard onSent={setSent} />;
}
