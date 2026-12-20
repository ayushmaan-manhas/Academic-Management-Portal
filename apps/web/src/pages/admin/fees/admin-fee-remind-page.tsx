import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, BellRing, CircleCheck, IndianRupee, QrCode, Upload, X } from 'lucide-react';
import { useId, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { Link, useLocation } from 'react-router';
import {
  feeReminderFormSchema,
  formatFeePeriod,
  UPI_QR_MAX_MB,
  type AmountMode,
  type Audience,
  type FeeReminderFormValues,
  type FeeReminderInput,
  type FeeReminderPreviewInput,
  type FeeReminderResult,
  type FeeSkipReason,
  type FeeType,
} from '@study-shack/shared';
import {
  Button,
  ButtonLink,
  Card,
  ChoiceChips,
  DatePicker,
  Dialog,
  Input,
  MoneyInput,
  Notice,
  Select,
  Skeleton,
  Switch,
  Textarea,
  toast,
  type ChipOption,
} from '../../../components/ui/index.ts';
import { checkPhotos, PHOTO_TYPES } from '../../../features/courses/material-photos.ts';
import { PrivateImage } from '../../../features/courses/private-image.tsx';
import { currentPeriod, monthChoices } from '../../../features/fees/fee-months.ts';
import {
  useReminderPreview,
  useSendFeeReminder,
  useUpiSettings,
} from '../../../features/fees/fee-queries.ts';
import {
  AudiencePicker,
  EMPTY_AUDIENCE,
  toAudience,
  type AudienceDraft,
  type PickedStudent,
} from '../../../features/notifications/audience-picker.tsx';
import { ApiError } from '../../../lib/api-client.ts';
import { addDays, formatDate, todayInIst } from '../../../lib/dates.ts';
import { formatFileSize, formatInr } from '../../../lib/format.ts';
import { useDebouncedValue } from '../../../lib/use-debounced-value.ts';

// The form's fields without the audience, as the schema hands them back.
type ReminderFields = Omit<FeeReminderInput, 'audience'>;

const FEE_TYPES: ReadonlyArray<ChipOption<FeeType>> = [
  { value: 'monthly', label: 'Monthly fee' },
  { value: 'other', label: 'Another fee' },
];
const AMOUNT_MODES: ReadonlyArray<ChipOption<AmountMode>> = [
  { value: 'assigned', label: 'Each student’s own monthly fee' },
  { value: 'fixed', label: 'One amount for everyone' },
];
const MONTH_OPTIONS = monthChoices(3, 3);
const FIELD_NAMES = ['period', 'label', 'amountMode', 'amount', 'dueDate', 'message'] as const;
const SKIP_REASONS: Record<FeeSkipReason, string> = {
  has_due: 'Already has a fee for this month',
  zero_amount: 'No monthly fee is set',
};

const students = (count: number): string => (count === 1 ? '1 student' : `${count} students`);
const fees = (count: number): string => (count === 1 ? '1 fee' : `${count} fees`);

// A student handed over by the page the teacher came from ("Send a fee reminder" on a
// student's page), so the audience starts with them chosen.
function studentFrom(state: unknown): PickedStudent | null {
  if (typeof state !== 'object' || state === null || !('student' in state)) return null;
  const student: unknown = state.student;
  if (typeof student !== 'object' || student === null) return null;
  const { id, name, detail } = student as Record<string, unknown>;
  return typeof id === 'string' && typeof name === 'string'
    ? { id, name, detail: typeof detail === 'string' ? detail : '' }
    : null;
}

// What sending would do, worked out by the server as the form changes.
function ReminderPreview({ input }: { input: FeeReminderPreviewInput | null }) {
  // The answer follows the form after a short pause, not on every key.
  const key = JSON.stringify(input);
  const settledKey = useDebouncedValue(key, 350);
  const settled = useMemo(
    () => JSON.parse(settledKey) as FeeReminderPreviewInput | null,
    [settledKey],
  );
  const preview = useReminderPreview(settled);

  if (input === null) {
    return (
      <p className="flex items-center gap-2 text-sm text-ink-muted">
        <IndianRupee aria-hidden="true" className="size-4 shrink-0" strokeWidth={1.5} />
        Finish the choices above to see the fees this would create.
      </p>
    );
  }
  if (preview.isError) {
    return (
      <Notice tone="danger">
        {preview.error instanceof ApiError
          ? preview.error.message
          : 'The fees could not be worked out. Check your connection.'}
      </Notice>
    );
  }
  if (settledKey !== key || preview.data === undefined) {
    return (
      <div role="status" className="grid gap-2">
        <Skeleton className="h-5 w-64" />
        <Skeleton className="h-4 w-48" />
        <span className="sr-only">Working out the fees</span>
      </div>
    );
  }

  const { willCreate, totalAmount, alreadyHaveDue, zeroAmount } = preview.data;
  return (
    <div aria-live="polite" className="grid gap-2 text-sm leading-6">
      {willCreate === 0 ? (
        <Notice tone="warning" title="This would create no fees">
          Nobody in this choice needs one. The reasons are below.
        </Notice>
      ) : (
        <p className="flex items-center gap-2 text-ink">
          <IndianRupee
            aria-hidden="true"
            className="size-4 shrink-0 text-brand"
            strokeWidth={1.5}
          />
          <span>
            This creates <strong className="font-semibold">{fees(willCreate)}</strong>,{' '}
            <strong className="font-semibold tabular-nums">{formatInr(totalAmount)}</strong> in all.
          </span>
        </p>
      )}
      {alreadyHaveDue > 0 ? (
        <p className="text-ink-muted">
          {students(alreadyHaveDue)} already {alreadyHaveDue === 1 ? 'has' : 'have'} a fee for this
          month and {alreadyHaveDue === 1 ? 'is' : 'are'} left out.
        </p>
      ) : null}
      {zeroAmount > 0 ? (
        <p className="text-ink-muted">
          {students(zeroAmount)} {zeroAmount === 1 ? 'has' : 'have'} no monthly fee set, so there is
          nothing to ask for. Set it under the student’s courses.
        </p>
      ) : null}
    </div>
  );
}

// After sending: how many fees were made, and who was left out and why.
function Sent({ result, onAgain }: { result: FeeReminderResult; onAgain: () => void }) {
  return (
    <Card>
      <div className="grid gap-5">
        <div className="flex items-start gap-3">
          <span className="glass grid size-11 shrink-0 place-items-center rounded-full text-success">
            <CircleCheck aria-hidden="true" className="size-6" strokeWidth={1.5} />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-heading font-medium break-words text-ink">
              {result.created === 0
                ? 'No fees were created'
                : `${fees(result.created)} created, ${formatInr(result.totalAmount)} in all`}
            </h3>
            <p className="mt-1 text-sm leading-6 break-words text-ink-muted">
              {result.created === 0
                ? 'Everyone in your choice was left out, for the reasons below.'
                : `“${result.title}” is in each student’s notifications now, with a link to their pay screen.`}
            </p>
          </div>
        </div>

        {result.skipped.length > 0 ? (
          <div className="border-t border-line pt-5">
            <h4 className="font-medium text-ink">Left out ({result.skipped.length})</h4>
            <ul className="mt-3 grid gap-2 text-sm">
              {result.skipped.map((entry) => (
                <li
                  key={entry.studentId}
                  className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5"
                >
                  <Link
                    to={`/admin/students/${entry.studentId}`}
                    className="font-medium text-ink underline-offset-4 hover:underline"
                  >
                    {entry.name}
                    {entry.admissionNo ? (
                      <span className="font-normal text-ink-muted"> · {entry.admissionNo}</span>
                    ) : null}
                  </Link>
                  <span className="text-ink-muted">{SKIP_REASONS[entry.reason]}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-3 border-t border-line pt-5">
          <ButtonLink to="/admin/fees">See the fees</ButtonLink>
          {result.notificationId ? (
            <ButtonLink to={`/admin/notifications/${result.notificationId}`} variant="secondary">
              Who has read it
            </ButtonLink>
          ) : null}
          <Button variant="ghost" onClick={onAgain}>
            Send another
          </Button>
        </div>
      </div>
    </Card>
  );
}

// What is about to be sent, held while the teacher confirms it.
interface Pending {
  fields: ReminderFields;
  audience: Audience;
}

function ReminderForm({ onSent }: { onSent: (result: FeeReminderResult) => void }) {
  const location = useLocation();
  const formId = useId();
  const send = useSendFeeReminder();
  const upi = useUpiSettings();
  const picker = useRef<HTMLInputElement>(null);
  const today = todayInIst();

  const [audience, setAudience] = useState<AudienceDraft>(() => {
    const student = studentFrom(location.state);
    return student ? { ...EMPTY_AUDIENCE, kind: 'students', students: [student] } : EMPTY_AUDIENCE;
  });
  const [audienceProblem, setAudienceProblem] = useState<string | null>(null);
  const [qr, setQr] = useState<File | null>(null);
  const [qrProblem, setQrProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [confirming, setConfirming] = useState(false);

  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    clearErrors,
    formState: { errors },
  } = useForm<FeeReminderFormValues, unknown, ReminderFields>({
    resolver: zodResolver(feeReminderFormSchema),
    defaultValues: {
      feeType: 'monthly',
      period: currentPeriod(),
      label: '',
      amountMode: 'assigned',
      amount: null,
      dueDate: addDays(today, 7),
      message: '',
      sendEmail: false,
    },
  });
  const [feeType, period, amountMode, amount] = useWatch({
    control,
    name: ['feeType', 'period', 'amountMode', 'amount'],
  });
  const month = typeof period === 'string' ? period : '';

  const chosen = toAudience(audience);
  // The question for the preview, or null while an answer could not be right yet.
  const previewInput: FeeReminderPreviewInput | null =
    chosen === null ||
    (feeType === 'monthly' && month === '') ||
    (amountMode === 'fixed' && typeof amount !== 'number')
      ? null
      : {
          audience: chosen,
          feeType,
          amountMode,
          ...(feeType === 'monthly' ? { period: month } : {}),
          ...(amountMode === 'fixed' ? { amount } : {}),
        };
  // The same request the preview made, so the confirmation reads it from the cache.
  const confirmPreview = useReminderPreview(confirming ? previewInput : null);

  const noUpi = upi.data !== undefined && !upi.data.id && !upi.data.qr && qr === null;

  const changeType = (next: FeeType): void => {
    setValue('feeType', next);
    // Another fee is always one amount; a monthly fee starts from each student's own.
    setValue('amountMode', next === 'other' ? 'fixed' : 'assigned');
    clearErrors(['period', 'label', 'amount', 'amountMode']);
  };

  const review = handleSubmit(
    (fields) => {
      setProblem(null);
      if (!chosen) {
        setAudienceProblem(
          audience.kind === 'students'
            ? 'Choose at least one student.'
            : 'Finish choosing who the fee is for.',
        );
        setProblem('Some details need a look. Each one is marked below.');
        return;
      }
      setPending({ fields, audience: chosen });
      setConfirming(true);
    },
    () => setProblem('Some details need a look. Each one is marked below.'),
  );

  const sendNow = (): void => {
    if (!pending) return;
    send.mutate(
      { reminder: { ...pending.fields, audience: pending.audience }, qr },
      {
        onSuccess: (result) => {
          setConfirming(false);
          if (result.created > 0) toast.success(`${fees(result.created)} created`);
          onSent(result);
        },
        onError: (error) => {
          setConfirming(false);
          if (!(error instanceof ApiError)) {
            setProblem('Something went wrong. Please try again.');
            return;
          }
          let placed = false;
          for (const [field, messages] of Object.entries(error.fields ?? {})) {
            const text = messages[0];
            if (!text) continue;
            const known = FIELD_NAMES.find((name) => name === field);
            if (known) {
              setError(known, { message: text });
              placed = true;
            } else if (field.startsWith('audience')) {
              setAudienceProblem(text);
              placed = true;
            }
          }
          setProblem(
            placed ? 'Some details need a look. Each one is marked below.' : error.message,
          );
        },
      },
    );
  };

  const handleQr = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    const complaint = checkPhotos([file], 1, UPI_QR_MAX_MB);
    setQrProblem(complaint);
    if (!complaint) setQr(file);
  };

  const confirmed = confirmPreview.data;

  return (
    <>
      <Card>
        <form
          id={formId}
          onSubmit={(event) => void review(event)}
          noValidate
          className="grid gap-7"
        >
          {problem ? (
            <Notice tone="danger" title="The reminder was not sent">
              {problem}
            </Notice>
          ) : null}
          {noUpi ? (
            <Notice
              tone="warning"
              title="Students have nothing to pay with yet"
              action={
                <ButtonLink to="/admin/settings" variant="secondary" size="sm">
                  Open Settings
                </ButtonLink>
              }
            >
              Add your UPI ID or a QR code in Settings first, or upload a QR code for this reminder
              below.
            </Notice>
          ) : null}

          <AudiencePicker
            value={audience}
            onChange={(next) => {
              setAudience(next);
              setAudienceProblem(null);
            }}
            error={audienceProblem}
          />

          <fieldset className="grid gap-5 border-t border-line pt-6">
            <legend className="sr-only">The fee</legend>
            <ChoiceChips
              label="What is the fee for?"
              showLabel
              options={FEE_TYPES}
              value={feeType}
              onChange={changeType}
            />

            {feeType === 'monthly' ? (
              <>
                <Controller
                  control={control}
                  name="period"
                  render={({ field }) => (
                    <Select
                      label="Month"
                      value={typeof field.value === 'string' ? field.value : ''}
                      onChange={field.onChange}
                      options={MONTH_OPTIONS}
                      error={errors.period?.message}
                      hint="A student gets one fee for a month. Anyone who already has it is left out."
                      className="max-w-xs"
                    />
                  )}
                />
                <ChoiceChips
                  label="How much?"
                  showLabel
                  options={AMOUNT_MODES}
                  value={amountMode}
                  onChange={(mode) => {
                    setValue('amountMode', mode);
                    clearErrors(['amount', 'amountMode']);
                  }}
                />
                {amountMode === 'assigned' ? (
                  <p className="text-sm leading-6 text-ink-muted">
                    Each student is asked for the monthly fees of the courses they are in, added up.
                  </p>
                ) : null}
              </>
            ) : (
              <Input
                label="What is it for?"
                autoComplete="off"
                hint="Students see this as the name of the fee: “Exam fee”, “Study material”."
                error={errors.label?.message}
                className="max-w-xl"
                {...register('label')}
              />
            )}

            {amountMode === 'fixed' ? (
              <Controller
                control={control}
                name="amount"
                render={({ field }) => (
                  <MoneyInput
                    label="Amount for each student (₹)"
                    value={typeof field.value === 'number' ? field.value : null}
                    onChange={field.onChange}
                    error={errors.amount?.message ?? errors.amountMode?.message}
                    className="max-w-xs"
                  />
                )}
              />
            ) : null}

            <Controller
              control={control}
              name="dueDate"
              render={({ field }) => (
                <DatePicker
                  label="Pay by"
                  value={field.value}
                  onChange={field.onChange}
                  min={today}
                  error={errors.dueDate?.message}
                  className="max-w-xs"
                />
              )}
            />
            <Textarea
              label="Note for the families (optional)"
              rows={3}
              hint="Shown on the pay screen and in the email."
              error={errors.message?.message}
              {...register('message')}
            />
          </fieldset>

          <fieldset className="grid gap-3 border-t border-line pt-6">
            <legend className="sr-only">QR code</legend>
            <p className="font-medium text-ink">QR code on the pay screen</p>
            <div className="flex flex-wrap items-start gap-4">
              {qr ? null : upi.data?.qr ? (
                <PrivateImage
                  url={upi.data.qr.url}
                  alt="The QR code from Settings"
                  width={upi.data.qr.width}
                  height={upi.data.qr.height}
                  natural
                  className="w-24 rounded-control border border-line"
                />
              ) : (
                <div className="grid size-24 place-items-center rounded-control border border-dashed border-ink-muted/50 text-ink-muted">
                  <QrCode aria-hidden="true" className="size-8" strokeWidth={1.25} />
                </div>
              )}
              <div className="grid min-w-0 flex-1 gap-3">
                <p className="text-sm leading-6 text-ink-muted">
                  {qr
                    ? 'These fees will show the code you chose here, not the one in Settings.'
                    : upi.data?.qr
                      ? 'The code from Settings is used. Upload another only if these fees go to a different account.'
                      : upi.data?.id
                        ? `There is no QR code in Settings, so students will see only the UPI ID (${upi.data.id}).`
                        : 'There is no QR code in Settings. Upload one for this reminder, or add it in Settings.'}
                </p>
                {qrProblem ? <Notice tone="danger">{qrProblem}</Notice> : null}
                {qr ? (
                  <div className="flex items-center justify-between gap-3 rounded-control border border-line bg-glass py-1.5 pr-1.5 pl-4">
                    <span className="min-w-0 text-sm text-ink">
                      <span className="block truncate">{qr.name}</span>
                      <span className="text-ink-muted">{formatFileSize(qr.size)}</span>
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Leave out ${qr.name}`}
                      onClick={() => setQr(null)}
                    >
                      <X aria-hidden="true" className="size-4" strokeWidth={1.5} />
                    </Button>
                  </div>
                ) : null}
                <input
                  ref={picker}
                  type="file"
                  accept={PHOTO_TYPES}
                  onChange={handleQr}
                  className="sr-only"
                  tabIndex={-1}
                  aria-hidden="true"
                />
                <div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => picker.current?.click()}
                    leftIcon={<Upload aria-hidden="true" className="size-4" strokeWidth={1.5} />}
                  >
                    {qr ? 'Choose a different code' : 'Use a different QR code'}
                  </Button>
                </div>
              </div>
            </div>
          </fieldset>

          <div className="border-t border-line pt-6">
            <Switch
              label="Also send it by email"
              description="To each student’s address and the parent’s, where we have one."
              {...register('sendEmail')}
            />
          </div>

          <div className="border-t border-line pt-6">
            <ReminderPreview input={previewInput} />
          </div>

          <div className="flex flex-wrap justify-end gap-3 border-t border-line pt-6">
            <ButtonLink to="/admin/fees" variant="ghost">
              Cancel
            </ButtonLink>
            <Button
              type="submit"
              leftIcon={<BellRing aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            >
              Review and send
            </Button>
          </div>
        </form>
      </Card>

      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Send this fee reminder?"
        description="Each student gets a fee to pay and a notification. A fee can be changed or cancelled later, but the message cannot be taken back."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Keep editing
            </Button>
            <Button
              data-autofocus
              loading={send.isPending}
              disabled={confirmed === undefined || confirmed.willCreate === 0}
              onClick={sendNow}
              leftIcon={<BellRing aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            >
              Send now
            </Button>
          </>
        }
      >
        {pending ? (
          <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-5 gap-y-3 text-sm">
            <dt className="text-ink-muted">Fee</dt>
            <dd className="font-medium break-words text-ink">
              {pending.fields.feeType === 'monthly' && pending.fields.period
                ? `Monthly fee for ${formatFeePeriod(pending.fields.period)}`
                : pending.fields.label}
            </dd>
            <dt className="text-ink-muted">To</dt>
            <dd className="text-ink">
              {confirmPreview.isError
                ? 'The fees could not be worked out. Close this and try again.'
                : confirmed === undefined
                  ? 'Working out the fees…'
                  : confirmed.willCreate === 0
                    ? 'Nobody: no student in this choice needs this fee.'
                    : `${confirmed.label} (${fees(confirmed.willCreate)})`}
            </dd>
            {confirmed && confirmed.willCreate > 0 ? (
              <>
                <dt className="text-ink-muted">In all</dt>
                <dd className="text-ink tabular-nums">{formatInr(confirmed.totalAmount)}</dd>
              </>
            ) : null}
            <dt className="text-ink-muted">Pay by</dt>
            <dd className="text-ink">{formatDate(pending.fields.dueDate)}</dd>
            <dt className="text-ink-muted">Email</dt>
            <dd className="text-ink">
              {!pending.fields.sendEmail
                ? 'Not sent by email'
                : confirmed === undefined
                  ? 'Also by email'
                  : confirmed.withEmail === 0
                    ? 'Asked for, but none of them has an email address on file'
                    : `Also emailed to ${confirmed.withEmail === 1 ? '1 family' : `${confirmed.withEmail} families`}`}
            </dd>
          </dl>
        ) : null}
      </Dialog>
    </>
  );
}

// Send a fee reminder: choose the students, the fee and the due date. Each student
// gets a fee to pay ("due"), a notification with a link to their pay screen, and an
// email too if asked.
export function AdminFeeRemindPage() {
  const [result, setResult] = useState<FeeReminderResult | null>(null);
  // A new key gives "Send another" a clean form.
  const [round, setRound] = useState(0);

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <div>
        <ButtonLink
          to="/admin/fees"
          variant="ghost"
          size="sm"
          leftIcon={<ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />}
        >
          Fees
        </ButtonLink>
      </div>
      <header>
        <h2 className="font-display text-title font-semibold text-ink">Send a fee reminder</h2>
        <p className="mt-1 text-ink-muted">
          Each student gets a fee to pay, with the amount, the date and your UPI details. Parents
          see it with their child’s login.
        </p>
      </header>

      {result ? (
        <Sent
          result={result}
          onAgain={() => {
            setResult(null);
            setRound((current) => current + 1);
          }}
        />
      ) : (
        <ReminderForm key={round} onSent={setResult} />
      )}
    </div>
  );
}
