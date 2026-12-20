import {
  ArrowRight,
  CalendarClock,
  CircleCheck,
  FileText,
  History,
  Hourglass,
  ReceiptText,
  Wallet,
  WifiOff,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PAYMENT_MODE_LABELS, type FeeDue, type Payment } from '@study-shack/shared';
import {
  Button,
  ButtonLink,
  Card,
  EmptyState,
  Notice,
  Pagination,
  Skeleton,
  SkeletonGroup,
  Tabs,
} from '../../../components/ui/index.ts';
import { StatTile } from '../../../components/ui/stat-tile.tsx';
import { DownloadButton, receiptFileName } from '../../../features/fees/download.tsx';
import {
  MY_DUE_PAGE_SIZE,
  PAYMENT_PAGE_SIZE,
  useMyDues,
  useMyFeeSummary,
  useMyPayments,
} from '../../../features/fees/fee-queries.ts';
import { FeeDueStatusBadge, PaymentStatusBadge } from '../../../features/fees/fee-status.tsx';
import { StatementDialog } from '../../../features/fees/statement-dialog.tsx';
import { ApiError } from '../../../lib/api-client.ts';
import { formatDate } from '../../../lib/dates.ts';
import { formatInr, formatInrWhole } from '../../../lib/format.ts';

const fees = (count: number): string => (count === 1 ? '1 fee' : `${count} fees`);

function LoadError({
  what,
  onRetry,
  error,
}: {
  what: string;
  onRetry: () => void;
  error: unknown;
}) {
  return (
    <Card padded={false}>
      <EmptyState
        tone="danger"
        icon={WifiOff}
        title={`${what} could not load`}
        description={
          error instanceof ApiError ? error.message : 'Check your connection and try again.'
        }
        action={
          <Button variant="secondary" onClick={onRetry}>
            Try again
          </Button>
        }
      />
    </Card>
  );
}

// One fee that still needs attention, with the way on to its pay screen.
function DueCard({ due }: { due: FeeDue }) {
  const rejected = due.status === 'pending' && due.payment?.status === 'rejected';
  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="grid min-w-0 gap-2">
          <div>
            <FeeDueStatusBadge status={due.status} overdue={due.overdue} />
          </div>
          <h3 className="font-display text-heading font-medium break-words text-ink">
            {due.label}
          </h3>
          <p className="text-sm text-ink-muted">
            {due.status === 'submitted'
              ? 'The teacher is checking your payment.'
              : `Pay by ${formatDate(due.dueDate)}`}
          </p>
          {rejected ? (
            <p className="text-sm leading-6 break-words text-ink">
              Your last payment was not accepted: {due.payment?.rejectReason ?? 'no reason given'}
            </p>
          ) : null}
        </div>
        <div className="grid justify-items-start gap-3 sm:justify-items-end">
          <p className="font-display text-title font-semibold text-ink tabular-nums">
            {formatInr(due.amount)}
          </p>
          <ButtonLink
            to={`/student/fees/${due.id}`}
            variant={due.status === 'pending' ? 'primary' : 'secondary'}
            rightIcon={<ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.5} />}
          >
            {due.status === 'pending' ? 'Pay now' : 'See progress'}
            <span className="sr-only">: {due.label}</span>
          </ButtonLink>
        </div>
      </div>
    </Card>
  );
}

function OpenDues() {
  const [page, setPage] = useState(1);
  const dues = useMyDues('open', page);
  const total = dues.data?.meta.total ?? 0;

  if (dues.isPending) {
    return (
      <SkeletonGroup label="Loading your fees" className="grid gap-4">
        <Skeleton className="h-40 rounded-card" />
        <Skeleton className="h-40 rounded-card" />
      </SkeletonGroup>
    );
  }
  if (dues.isError) {
    return <LoadError what="Your fees" error={dues.error} onRetry={() => void dues.refetch()} />;
  }
  if (dues.data.items.length === 0) {
    return (
      <Card padded={false}>
        <EmptyState
          icon={CircleCheck}
          title="Nothing to pay"
          description="You are all paid up. When the teacher sends a fee reminder, it shows here and in your notifications."
        />
      </Card>
    );
  }
  return (
    <div className="grid gap-4">
      <ul aria-label="Fees to pay" className="grid gap-4">
        {dues.data.items.map((due) => (
          <li key={due.id}>
            <DueCard due={due} />
          </li>
        ))}
      </ul>
      {total > MY_DUE_PAGE_SIZE ? (
        <Pagination page={page} limit={MY_DUE_PAGE_SIZE} total={total} onPageChange={setPage} />
      ) : null}
    </div>
  );
}

// One payment in the history: what it was for, how it was paid and what became of it.
function PaymentRow({ payment }: { payment: Payment }) {
  return (
    <li className="glass rounded-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="grid min-w-0 gap-1.5">
          <div>
            <PaymentStatusBadge status={payment.status} />
          </div>
          <Link
            to={`/student/fees/${payment.feeDueId}`}
            className="font-medium break-words text-ink underline-offset-4 hover:underline"
          >
            {payment.label}
          </Link>
          <p className="text-sm break-words text-ink-muted">
            {PAYMENT_MODE_LABELS[payment.mode]} · paid on {formatDate(payment.paidOn)}
            {payment.transactionId ? (
              <>
                {' '}
                · <span className="break-all tabular-nums">{payment.transactionId}</span>
              </>
            ) : null}
          </p>
          {payment.status === 'rejected' && payment.rejectReason ? (
            <p className="text-sm leading-6 break-words text-ink">
              Not accepted: {payment.rejectReason}
            </p>
          ) : null}
        </div>
        <div className="grid justify-items-start gap-2 sm:justify-items-end">
          <p className="font-medium text-ink tabular-nums">{formatInr(payment.amount)}</p>
          {payment.receiptNo && payment.receiptUrl ? (
            <DownloadButton
              size="sm"
              path={payment.receiptUrl}
              fileName={receiptFileName(payment.receiptNo)}
            >
              Receipt
              <span className="sr-only"> {payment.receiptNo}</span>
            </DownloadButton>
          ) : null}
        </div>
      </div>
    </li>
  );
}

function PaymentHistory() {
  const [page, setPage] = useState(1);
  const payments = useMyPayments(page);
  const total = payments.data?.meta.total ?? 0;

  if (payments.isPending) {
    return (
      <SkeletonGroup label="Loading your payments" className="grid gap-3">
        <Skeleton className="h-28 rounded-card" />
        <Skeleton className="h-28 rounded-card" />
        <Skeleton className="h-28 rounded-card" />
      </SkeletonGroup>
    );
  }
  if (payments.isError) {
    return (
      <LoadError
        what="Your payments"
        error={payments.error}
        onRetry={() => void payments.refetch()}
      />
    );
  }
  if (payments.data.items.length === 0) {
    return (
      <Card padded={false}>
        <EmptyState
          icon={ReceiptText}
          title="No payments yet"
          description="Each payment you report shows here, with its receipt once the teacher has verified it."
        />
      </Card>
    );
  }
  return (
    <div className="grid gap-4">
      <ul aria-label="Payment history" className="grid gap-3">
        {payments.data.items.map((payment) => (
          <PaymentRow key={payment.id} payment={payment} />
        ))}
      </ul>
      {total > PAYMENT_PAGE_SIZE ? (
        <Pagination page={page} limit={PAYMENT_PAGE_SIZE} total={total} onPageChange={setPage} />
      ) : null}
    </div>
  );
}

type TabId = 'open' | 'history';

// The student's fees: what is left to pay, and every payment made so far with its
// receipt. Parents see the same page with their child's login.
export function StudentFeesPage() {
  const [params, setParams] = useSearchParams();
  const summary = useMyFeeSummary();
  const [statementOpen, setStatementOpen] = useState(false);
  const tab: TabId = params.get('tab') === 'history' ? 'history' : 'open';
  const figures = summary.data;

  return (
    <div className="mx-auto grid max-w-4xl gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-title font-semibold text-ink">Fees</h2>
          <p className="mt-1 max-w-2xl text-ink-muted">
            Pay by UPI from any app, then enter the transaction ID. The teacher verifies it and your
            receipt appears here.
          </p>
        </div>
        <Button
          variant="secondary"
          onClick={() => setStatementOpen(true)}
          leftIcon={<FileText aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Statement
        </Button>
      </header>

      {summary.isError ? null : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          <StatTile
            label="To pay"
            icon={Wallet}
            value={figures ? formatInrWhole(figures.toPay.amount) : undefined}
            detail={figures ? fees(figures.toPay.count) : null}
          />
          <StatTile
            label="Next due date"
            icon={CalendarClock}
            value={
              figures ? (figures.nextDueDate ? formatDate(figures.nextDueDate) : 'None') : undefined
            }
            detail={
              figures ? (figures.nextDueDate ? 'The earliest fee to pay' : 'Nothing is due') : null
            }
          />
          <StatTile
            label="Being checked"
            icon={Hourglass}
            value={figures ? String(figures.beingChecked) : undefined}
            detail={figures ? 'Payments with the teacher' : null}
            className="col-span-2 lg:col-span-1"
          />
        </div>
      )}

      {figures && figures.overdue > 0 ? (
        <Notice tone="warning" title={`${fees(figures.overdue)} past the due date`}>
          Please pay as soon as you can. If you have already paid, enter the transaction ID on the
          fee’s page so the teacher can verify it.
        </Notice>
      ) : null}

      <Tabs
        label="Fees"
        value={tab}
        onChange={(id) => setParams(id === 'history' ? { tab: 'history' } : {}, { replace: true })}
        tabs={[
          {
            id: 'open',
            label: 'To pay',
            icon: <Wallet aria-hidden="true" className="size-4" strokeWidth={1.5} />,
            content: (
              <div className="pt-5">
                <OpenDues />
              </div>
            ),
          },
          {
            id: 'history',
            label: 'Payment history',
            icon: <History aria-hidden="true" className="size-4" strokeWidth={1.5} />,
            content: (
              <div className="pt-5">
                <PaymentHistory />
              </div>
            ),
          },
        ]}
      />

      <StatementDialog
        open={statementOpen}
        onClose={() => setStatementOpen(false)}
        path="/me/statement.pdf"
        filePrefix="fee-statement"
      />
    </div>
  );
}
