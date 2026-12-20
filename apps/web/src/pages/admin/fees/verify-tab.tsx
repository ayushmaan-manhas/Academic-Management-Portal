import { CircleCheck, CircleX, PartyPopper, TriangleAlert, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { AdminPayment } from '@study-shack/shared';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Pagination,
  Skeleton,
  SkeletonGroup,
} from '../../../components/ui/index.ts';
import { CopyButton } from '../../../components/ui/copy-button.tsx';
import { PhotoGallery } from '../../../features/courses/photo-gallery.tsx';
import { PAYMENT_PAGE_SIZE, useAdminPayments } from '../../../features/fees/fee-queries.ts';
import { ApiError } from '../../../lib/api-client.ts';
import { formatDate, formatTimeAgo } from '../../../lib/dates.ts';
import { formatInr } from '../../../lib/format.ts';
import { RejectPaymentDialog, VerifyDialog, type PaymentToDecide } from './payment-dialogs.tsx';

interface CheckCardProps {
  payment: AdminPayment;
  onVerify: () => void;
  onReject: () => void;
}

// One payment waiting to be checked: who paid, for what, the transaction ID to look
// for in the bank, the screenshot if they sent one, and the two answers.
function CheckCard({ payment, onVerify, onReject }: CheckCardProps) {
  // The fee was changed after the family paid: the amounts no longer agree.
  const differs = payment.amount !== payment.due.amount;

  return (
    <Card>
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-start">
        <div className="grid min-w-0 gap-4">
          <div>
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h3 className="font-display text-heading font-medium break-words text-ink">
                <Link
                  to={`/admin/students/${payment.student.id}`}
                  className="underline-offset-4 hover:underline"
                >
                  {payment.student.name}
                </Link>
              </h3>
              <span className="font-display text-heading font-semibold text-ink tabular-nums">
                {formatInr(payment.amount)}
              </span>
            </div>
            <p className="mt-1 text-sm break-words text-ink-muted">
              {payment.label} · {payment.student.admissionNo ?? 'No admission number'} ·{' '}
              {payment.student.branchName}
            </p>
          </div>

          <dl className="grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-x-5 gap-y-2.5 text-sm">
            <dt className="text-ink-muted">Transaction ID</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <span className="font-medium break-all text-ink tabular-nums">
                {payment.transactionId ?? 'None'}
              </span>
              {payment.transactionId ? (
                <CopyButton value={payment.transactionId} label="Copy" variant="ghost" size="sm" />
              ) : null}
            </dd>
            <dt className="text-ink-muted">Paid on</dt>
            <dd className="text-ink">{formatDate(payment.paidOn)}</dd>
            <dt className="text-ink-muted">Reported</dt>
            <dd className="text-ink">{formatTimeAgo(payment.submittedAt)}</dd>
            <dt className="text-ink-muted">Was due</dt>
            <dd className="text-ink">{formatDate(payment.due.dueDate)}</dd>
          </dl>

          {differs ? (
            <span>
              <Badge tone="warning" icon={TriangleAlert}>
                The fee is now {formatInr(payment.due.amount)}
              </Badge>
            </span>
          ) : null}
        </div>

        {payment.screenshot ? (
          <PhotoGallery
            photos={[{ key: payment.id, ...payment.screenshot }]}
            title={`the payment screenshot from ${payment.student.name}`}
            className="grid w-28 grid-cols-1 sm:grid-cols-1 lg:grid-cols-1"
          />
        ) : (
          <p className="text-sm text-ink-muted md:max-w-32 md:text-right">No screenshot sent</p>
        )}
      </div>

      <div className="mt-5 flex flex-wrap gap-3 border-t border-line pt-5">
        <Button
          onClick={onVerify}
          leftIcon={<CircleCheck aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Verify
          <span className="sr-only">: {payment.student.name}</span>
        </Button>
        <Button
          variant="secondary"
          onClick={onReject}
          leftIcon={<CircleX aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Do not accept
          <span className="sr-only">: {payment.student.name}</span>
        </Button>
      </div>
    </Card>
  );
}

// The verification queue: UPI payments students have reported, oldest first. The
// teacher looks each one up in her bank, then verifies it or says why not.
export function VerifyTab() {
  const [page, setPage] = useState(1);
  const payments = useAdminPayments({ status: 'submitted', studentId: '', page });
  const [deciding, setDeciding] = useState<PaymentToDecide | null>(null);
  const [answer, setAnswer] = useState<'verify' | 'reject' | null>(null);

  const decide = (payment: AdminPayment, kind: 'verify' | 'reject'): void => {
    setDeciding({
      id: payment.id,
      amount: payment.amount,
      transactionId: payment.transactionId,
      studentName: payment.student.name,
    });
    setAnswer(kind);
  };

  const total = payments.data?.meta.total ?? 0;

  return (
    <div className="grid max-w-4xl gap-5 pt-5">
      {payments.isPending ? (
        <SkeletonGroup label="Loading the payments to check" className="grid gap-5">
          <Skeleton className="h-64 rounded-card" />
          <Skeleton className="h-64 rounded-card" />
        </SkeletonGroup>
      ) : payments.isError ? (
        <Card padded={false}>
          <EmptyState
            tone="danger"
            icon={WifiOff}
            title="The payments could not load"
            description={
              payments.error instanceof ApiError
                ? payments.error.message
                : 'Check your connection and try again.'
            }
            action={
              <Button variant="secondary" onClick={() => void payments.refetch()}>
                Try again
              </Button>
            }
          />
        </Card>
      ) : payments.data.items.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon={PartyPopper}
            title="Nothing to check"
            description="When a student reports a UPI payment, it waits here for you. You get a notification the moment it arrives."
          />
        </Card>
      ) : (
        <ul aria-label="Payments to check" className="grid gap-5">
          {payments.data.items.map((payment) => (
            <li key={payment.id}>
              <CheckCard
                payment={payment}
                onVerify={() => decide(payment, 'verify')}
                onReject={() => decide(payment, 'reject')}
              />
            </li>
          ))}
        </ul>
      )}

      {total > PAYMENT_PAGE_SIZE ? (
        <Pagination page={page} limit={PAYMENT_PAGE_SIZE} total={total} onPageChange={setPage} />
      ) : null}

      <VerifyDialog payment={deciding} open={answer === 'verify'} onClose={() => setAnswer(null)} />
      <RejectPaymentDialog
        payment={deciding}
        open={answer === 'reject'}
        onClose={() => setAnswer(null)}
      />
    </div>
  );
}
