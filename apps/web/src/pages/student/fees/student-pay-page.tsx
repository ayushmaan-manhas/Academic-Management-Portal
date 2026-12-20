import { zodResolver } from '@hookform/resolvers/zod';
import {
  ArrowLeft,
  CircleCheck,
  ImagePlus,
  SearchX,
  Send,
  Smartphone,
  WifiOff,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { Link, useParams } from 'react-router';
import {
  buildUpiLink,
  PAYMENT_SCREENSHOT_MAX_MB,
  paymentSubmitSchema,
  type FeeDue,
  type PaymentSubmitFormValues,
  type PaymentSubmitInput,
} from '@study-shack/shared';
import {
  Button,
  ButtonLink,
  Card,
  DatePicker,
  EmptyState,
  Input,
  Notice,
  Skeleton,
  SkeletonGroup,
  toast,
} from '../../../components/ui/index.ts';
import { buttonClasses } from '../../../components/ui/button.tsx';
import { CopyButton } from '../../../components/ui/copy-button.tsx';
import { Timeline } from '../../../components/ui/timeline.tsx';
import { useAuth } from '../../../features/auth/auth-store.ts';
import { LinkedText } from '../../../features/courses/linked-text.tsx';
import { checkPhotos, PHOTO_TYPES } from '../../../features/courses/material-photos.ts';
import { PrivateImage } from '../../../features/courses/private-image.tsx';
import { DownloadButton, receiptFileName } from '../../../features/fees/download.tsx';
import { dueTimeline } from '../../../features/fees/due-timeline.ts';
import { useMyDue, useSubmitPayment } from '../../../features/fees/fee-queries.ts';
import { FeeDueStatusBadge } from '../../../features/fees/fee-status.tsx';
import { PaymentDetails } from '../../../features/fees/payment-details.tsx';
import { ApiError, applyFieldErrors } from '../../../lib/api-client.ts';
import { formatDate, todayInIst } from '../../../lib/dates.ts';
import { formatFileSize, formatInr } from '../../../lib/format.ts';
import { useFinePointer } from '../../../lib/use-media-query.ts';
import { celebrate } from '../../../motion/confetti.ts';
import { useReducedMotion } from '../../../motion/motion-preference.tsx';
import { Tilt } from '../../../motion/tilt.tsx';

const backLinkClasses =
  'inline-flex items-center gap-2 rounded-full text-sm font-medium text-ink-muted transition-colors duration-150 hover:text-ink';

function BackLink() {
  return (
    <Link to="/student/fees" className={backLinkClasses}>
      <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />
      All fees
    </Link>
  );
}

// Step 1: where to send the money. The QR code sits on a glowing card that tilts
// towards the pointer; under it are the UPI ID to copy and, on a phone, a button that
// opens a UPI app with the payee and the amount filled in.
function PayWith({ due }: { due: FeeDue }) {
  // A "upi:" link only works where a UPI app is installed, which means a phone.
  const onPhone = !useFinePointer();
  const { id, payeeName, qr } = due.upi;

  return (
    <Card>
      <h3 className="font-display text-heading font-medium text-ink">1. Pay by UPI</h3>
      <p className="mt-1 text-sm leading-6 text-ink-muted">
        {qr
          ? 'Scan the code with any UPI app (GPay, PhonePe, Paytm, BHIM), or pay the UPI ID below.'
          : 'Pay the UPI ID below from any UPI app (GPay, PhonePe, Paytm, BHIM).'}{' '}
        Enter exactly <strong className="font-semibold text-ink">{formatInr(due.amount)}</strong>.
      </p>

      {qr ? (
        <Tilt max={7} className="mx-auto mt-6 w-full max-w-64">
          <div className="relative">
            {/* The glow: a blurred wash of the brand gradient behind the card. */}
            <span
              aria-hidden="true"
              className="absolute -inset-3 rounded-card bg-aurora opacity-35 blur-2xl"
            />
            <div className="glass-strong relative rounded-card p-3 shadow-glow">
              <PrivateImage
                url={qr.url}
                alt={`UPI QR code to pay ${payeeName}`}
                width={qr.width}
                height={qr.height}
                natural
                className="w-full rounded-control"
              />
            </div>
          </div>
        </Tilt>
      ) : null}

      <dl className="mt-6 grid gap-3 text-sm">
        {id ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-line bg-glass px-4 py-2.5">
            <div className="min-w-0">
              <dt className="text-ink-muted">UPI ID</dt>
              <dd className="font-medium break-all text-ink">{id}</dd>
            </div>
            <CopyButton value={id} label="Copy UPI ID" size="sm" />
          </div>
        ) : null}
        <div className="px-4">
          <dt className="text-ink-muted">Paying to</dt>
          <dd className="font-medium break-words text-ink">{payeeName}</dd>
        </div>
      </dl>

      {id && onPhone ? (
        <a
          href={buildUpiLink({ id, payeeName, amount: due.amount, note: due.label })}
          className={buttonClasses({ variant: 'secondary', fullWidth: true, className: 'mt-5' })}
        >
          <Smartphone aria-hidden="true" className="size-5" strokeWidth={1.5} />
          Pay with a UPI app
        </a>
      ) : null}
      {!id && !qr ? (
        <Notice tone="warning" className="mt-5">
          The academy has not added its UPI details to this fee. Ask the teacher how to pay.
        </Notice>
      ) : null}
    </Card>
  );
}

// Step 2: "I have paid". The transaction ID is what the teacher looks for in her bank.
function ReportForm({ due }: { due: FeeDue }) {
  const submit = useSubmitPayment(due.id);
  const picker = useRef<HTMLInputElement>(null);
  const today = todayInIst();
  const [screenshot, setScreenshot] = useState<File | null>(null);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PaymentSubmitFormValues, unknown, PaymentSubmitInput>({
    resolver: zodResolver(paymentSubmitSchema),
    defaultValues: { transactionId: '', paidOn: today },
  });

  const onSubmit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      await submit.mutateAsync({ ...values, screenshot });
      toast.success('Sent to the teacher', {
        description: 'You will get a notification when it is verified.',
      });
    } catch (error) {
      setProblem(
        applyFieldErrors(error, ['transactionId', 'paidOn'], (field, issue) =>
          setError(field, issue),
        ),
      );
    }
  });

  const handleFile = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.currentTarget.files?.[0];
    // Clear the picker, so choosing the same file again still fires this handler.
    event.currentTarget.value = '';
    if (!file) return;
    const complaint = checkPhotos([file], 1, PAYMENT_SCREENSHOT_MAX_MB);
    setPhotoProblem(complaint);
    if (!complaint) setScreenshot(file);
  };

  return (
    <Card>
      <h3 className="font-display text-heading font-medium text-ink">2. Tell us you have paid</h3>
      <p className="mt-1 text-sm leading-6 text-ink-muted">
        Your UPI app shows a transaction ID (also called UTR or UPI reference) once the payment goes
        through. The teacher uses it to find your payment.
      </p>
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="mt-5 grid gap-4">
        {problem ? (
          <Notice tone="danger" title="Your payment was not sent">
            {problem}
          </Notice>
        ) : null}
        <Input
          label="Transaction ID"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          hint="Usually 12 digits"
          error={errors.transactionId?.message}
          {...register('transactionId')}
        />
        <Controller
          control={control}
          name="paidOn"
          render={({ field }) => (
            <DatePicker
              label="Paid on"
              value={field.value}
              onChange={field.onChange}
              max={today}
              error={errors.paidOn?.message}
            />
          )}
        />

        <div className="grid gap-2">
          <p className="text-sm font-medium text-ink">Screenshot (optional)</p>
          <p className="text-sm leading-6 text-ink-muted">
            A screenshot of the payment helps the teacher verify it faster. JPEG, PNG or WebP, at
            most {PAYMENT_SCREENSHOT_MAX_MB} MB.
          </p>
          {photoProblem ? <Notice tone="danger">{photoProblem}</Notice> : null}
          {screenshot ? (
            <div className="flex items-center justify-between gap-3 rounded-control border border-line bg-glass py-1.5 pr-1.5 pl-4">
              <span className="min-w-0 text-sm text-ink">
                <span className="block truncate">{screenshot.name}</span>
                <span className="text-ink-muted">{formatFileSize(screenshot.size)}</span>
              </span>
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Leave out ${screenshot.name}`}
                onClick={() => setScreenshot(null)}
              >
                <X aria-hidden="true" className="size-4" strokeWidth={1.5} />
              </Button>
            </div>
          ) : null}
          <input
            ref={picker}
            type="file"
            accept={PHOTO_TYPES}
            onChange={handleFile}
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
          />
          <div>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => picker.current?.click()}
              leftIcon={<ImagePlus aria-hidden="true" className="size-4" strokeWidth={1.5} />}
            >
              {screenshot ? 'Choose a different screenshot' : 'Add a screenshot'}
            </Button>
          </div>
        </div>

        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={isSubmitting}
          leftIcon={<Send aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          I have paid {formatInr(due.amount)}
        </Button>
      </form>
    </Card>
  );
}

// What the right-hand side shows once there is nothing left for the student to do.
function Outcome({ due, payerName }: { due: FeeDue; payerName: string }) {
  const payment = due.payment;

  if (due.status === 'cancelled') {
    return (
      <Card>
        <Notice tone="info" title="This fee was cancelled">
          The teacher cancelled it, so there is nothing to pay.
        </Notice>
      </Card>
    );
  }

  if (due.status === 'paid') {
    return (
      <Card>
        <div className="flex items-start gap-3">
          <span className="grid size-11 shrink-0 animate-pop place-items-center rounded-full bg-success/15 text-success">
            <CircleCheck aria-hidden="true" className="size-6" strokeWidth={1.75} />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-heading font-medium text-ink">Paid. Thank you!</h3>
            <p className="mt-1 text-sm leading-6 text-ink-muted">
              {payment?.mode === 'cash'
                ? 'The teacher recorded your cash payment.'
                : 'The teacher has verified your payment.'}{' '}
              Your receipt is ready.
            </p>
          </div>
        </div>
        {payment?.receiptNo && payment.receiptUrl ? (
          <DownloadButton
            variant="primary"
            className="mt-5"
            path={payment.receiptUrl}
            fileName={receiptFileName(payment.receiptNo)}
          >
            Download receipt {payment.receiptNo}
          </DownloadButton>
        ) : null}
        {payment ? (
          <div className="mt-5 border-t border-line pt-5">
            <PaymentDetails payment={payment} payerName={payerName} withReceipt={false} />
          </div>
        ) : null}
      </Card>
    );
  }

  // Being checked.
  return (
    <Card>
      <h3 className="font-display text-heading font-medium text-ink">
        We are checking your payment
      </h3>
      <p className="mt-1 text-sm leading-6 text-ink-muted">
        The teacher looks for it in the bank, usually within a day. You do not need to stay here:
        you will get a notification, and this page updates by itself.
      </p>
      {payment ? (
        <div className="mt-5 border-t border-line pt-5">
          <PaymentDetails payment={payment} payerName={payerName} />
        </div>
      ) : null}
    </Card>
  );
}

function PayScreen({ due }: { due: FeeDue }) {
  const { user } = useAuth();
  const reduced = useReducedMotion();
  const payerName = user?.name ?? 'you';

  // Confetti at the moment the teacher verifies, while this page is open. The live
  // connection fetches the due again, and its status goes from "submitted" to "paid".
  const before = useRef(due.status);
  useEffect(() => {
    if (before.current === 'submitted' && due.status === 'paid' && !reduced) void celebrate();
    before.current = due.status;
  }, [due.status, reduced]);

  const rejected = due.status === 'pending' && due.payment?.status === 'rejected';

  return (
    <div className="grid gap-6">
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-x-8 gap-y-4">
          <div className="grid min-w-0 gap-2">
            <div>
              <FeeDueStatusBadge status={due.status} overdue={due.overdue} />
            </div>
            <h2 className="font-display text-title font-semibold break-words text-ink">
              {due.label}
            </h2>
            <p className="text-ink-muted">
              {due.status === 'paid' || due.status === 'cancelled'
                ? `Was due on ${formatDate(due.dueDate)}`
                : `Pay by ${formatDate(due.dueDate)}`}
            </p>
          </div>
          <p className="font-display text-display font-semibold text-ink tabular-nums">
            {formatInr(due.amount)}
          </p>
        </div>
        {due.message ? (
          <div className="mt-5 border-t border-line pt-5 text-ink">
            <LinkedText text={due.message} />
          </div>
        ) : null}
      </Card>

      {rejected ? (
        <Notice tone="warning" title="Your last payment was not accepted">
          {due.payment?.rejectReason ?? 'The teacher could not find it.'} Check the transaction ID
          and send it again below. If you have not paid yet, pay first.
        </Notice>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <div className="grid min-w-0 gap-6">
          {due.status === 'pending' ? (
            <>
              <PayWith due={due} />
              <ReportForm due={due} />
            </>
          ) : (
            <Outcome due={due} payerName={payerName} />
          )}
        </div>
        <Card>
          <h3 className="font-display text-heading font-medium text-ink">Progress</h3>
          <div aria-live="polite" className="mt-5">
            <Timeline label="Progress of this fee" steps={dueTimeline(due, 'student')} />
          </div>
        </Card>
      </div>
    </div>
  );
}

// The pay screen for one fee (/student/fees/:id): the amount, how to pay it by UPI,
// the form that reports the payment, and a timeline that moves as the teacher
// verifies it, without a page refresh.
export function StudentPayPage() {
  const { id } = useParams();
  const due = useMyDue(id);

  if (due.isPending) {
    return (
      <div className="mx-auto grid max-w-5xl gap-6">
        <BackLink />
        <SkeletonGroup label="Loading the fee" className="grid gap-6">
          <Skeleton className="h-40 rounded-card" />
          <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Skeleton className="h-96 rounded-card" />
            <Skeleton className="h-64 rounded-card" />
          </div>
        </SkeletonGroup>
      </div>
    );
  }

  if (due.isError) {
    const missing = due.error instanceof ApiError && due.error.status === 404;
    return (
      <div className="mx-auto grid max-w-5xl gap-6">
        <BackLink />
        <Card padded={false}>
          <EmptyState
            tone={missing ? 'neutral' : 'danger'}
            icon={missing ? SearchX : WifiOff}
            title={missing ? 'This fee was not found' : 'This fee could not load'}
            description={
              missing
                ? 'The link may be old. Your fees are all on the Fees page.'
                : 'Check your connection and try again.'
            }
            action={
              missing ? (
                <ButtonLink to="/student/fees">All fees</ButtonLink>
              ) : (
                <Button variant="secondary" onClick={() => void due.refetch()}>
                  Try again
                </Button>
              )
            }
          />
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto grid max-w-5xl gap-6">
      <BackLink />
      <PayScreen due={due.data} />
    </div>
  );
}
