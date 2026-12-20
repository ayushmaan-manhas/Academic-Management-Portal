import { Banknote, BellRing, CircleCheck, CircleX, Pencil, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { AdminFeeDue } from '@study-shack/shared';
import { Button, Drawer, Notice } from '../../../components/ui/index.ts';
import { Timeline } from '../../../components/ui/timeline.tsx';
import { dueTimeline } from '../../../features/fees/due-timeline.ts';
import { useAdminDue } from '../../../features/fees/fee-queries.ts';
import { FeeDueStatusBadge } from '../../../features/fees/fee-status.tsx';
import { PaymentDetails } from '../../../features/fees/payment-details.tsx';
import { LinkedText } from '../../../features/courses/linked-text.tsx';
import { formatDate, formatDateTime } from '../../../lib/dates.ts';
import { formatInr } from '../../../lib/format.ts';
import { CancelDueDialog, CashDialog, EditDueDialog, RemindDialog } from './due-dialogs.tsx';
import { RejectPaymentDialog, VerifyDialog } from './payment-dialogs.tsx';

type Action = 'edit' | 'cancel' | 'cash' | 'remind' | 'verify' | 'reject';

function DueBody({ due }: { due: AdminFeeDue }) {
  // The dialog that is open, and the last one, kept while it animates away.
  const [action, setAction] = useState<Action | null>(null);
  const close = (): void => setAction(null);
  const payment = due.payment;
  const toDecide =
    payment && payment.status === 'submitted'
      ? {
          id: payment.id,
          amount: payment.amount,
          transactionId: payment.transactionId,
          studentName: due.student.name,
        }
      : null;

  return (
    <div className="grid gap-6">
      <div className="grid gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <p className="font-display text-title font-semibold text-ink tabular-nums">
            {formatInr(due.amount)}
          </p>
          <FeeDueStatusBadge status={due.status} overdue={due.overdue} />
        </div>
        <p className="break-words text-ink">{due.label}</p>
        <p className="text-sm text-ink-muted">
          <Link
            to={`/admin/students/${due.student.id}`}
            className="font-medium text-ink underline-offset-4 hover:underline"
          >
            {due.student.name}
          </Link>
          {due.student.admissionNo ? ` · ${due.student.admissionNo}` : ''} ·{' '}
          {due.student.branchName}
        </p>
      </div>

      <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-5 gap-y-2.5 text-sm">
        <dt className="text-ink-muted">Due date</dt>
        <dd className="text-ink">{formatDate(due.dueDate)}</dd>
        {due.lastRemindedAt ? (
          <>
            <dt className="text-ink-muted">Last reminded</dt>
            <dd className="text-ink">{formatDateTime(due.lastRemindedAt)}</dd>
          </>
        ) : null}
        {due.cancelReason ? (
          <>
            <dt className="text-ink-muted">Why cancelled</dt>
            <dd className="break-words text-ink">{due.cancelReason}</dd>
          </>
        ) : null}
        {due.message ? (
          <>
            <dt className="text-ink-muted">Your note</dt>
            <dd className="text-ink">
              <LinkedText text={due.message} />
            </dd>
          </>
        ) : null}
      </dl>

      <section aria-label="Progress" className="border-t border-line pt-5">
        <Timeline label="Progress of this fee" steps={dueTimeline(due, 'admin')} />
      </section>

      {payment ? (
        <section className="border-t border-line pt-5">
          <h3 className="mb-3 font-medium text-ink">
            {payment.status === 'rejected' ? 'The last payment' : 'The payment'}
          </h3>
          <PaymentDetails payment={payment} payerName={due.student.name} />
        </section>
      ) : null}

      {due.status === 'submitted' && toDecide ? (
        <div className="grid gap-3 border-t border-line pt-5">
          <Notice tone="info">
            Look for this transaction ID and amount in your bank or UPI app before you verify.
          </Notice>
          <div className="flex flex-wrap gap-3">
            <Button
              onClick={() => setAction('verify')}
              leftIcon={<CircleCheck aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            >
              Verify
            </Button>
            <Button
              variant="secondary"
              onClick={() => setAction('reject')}
              leftIcon={<CircleX aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            >
              Do not accept
            </Button>
          </div>
        </div>
      ) : null}

      {due.status === 'pending' ? (
        <div className="flex flex-wrap gap-3 border-t border-line pt-5">
          <Button
            onClick={() => setAction('cash')}
            leftIcon={<Banknote aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Record cash
          </Button>
          <Button
            variant="secondary"
            onClick={() => setAction('remind')}
            leftIcon={<BellRing aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Remind
          </Button>
          <Button
            variant="secondary"
            onClick={() => setAction('edit')}
            leftIcon={<Pencil aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Change
          </Button>
          <Button
            variant="ghost"
            onClick={() => setAction('cancel')}
            leftIcon={<Trash2 aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Cancel fee
          </Button>
        </div>
      ) : null}

      <EditDueDialog due={due} open={action === 'edit'} onClose={close} />
      <CancelDueDialog due={due} open={action === 'cancel'} onClose={close} />
      <CashDialog due={due} open={action === 'cash'} onClose={close} />
      <RemindDialog dueIds={[due.id]} open={action === 'remind'} onClose={close} />
      <VerifyDialog payment={toDecide} open={action === 'verify'} onClose={close} />
      <RejectPaymentDialog payment={toDecide} open={action === 'reject'} onClose={close} />
    </div>
  );
}

interface DueDrawerProps {
  // The row the drawer was opened from. The caller keeps it while the drawer closes.
  due: AdminFeeDue | null;
  open: boolean;
  onClose: () => void;
}

// One fee, opened from a list: what is owed, how far the payment has got, and what
// the teacher can do about it (verify, record cash, remind, change or cancel).
export function DueDrawer({ due, open, onClose }: DueDrawerProps) {
  // The list's row shows at once; the fresh copy replaces it, and again after a change.
  const fresh = useAdminDue(open && due ? due.id : null, due ?? undefined);
  const shown = fresh.data ?? due;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Fee"
      {...(shown ? { description: `For ${shown.student.name}` } : {})}
    >
      {shown ? <DueBody key={shown.id} due={shown} /> : null}
    </Drawer>
  );
}
