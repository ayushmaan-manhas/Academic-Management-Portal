import { PAYMENT_MODE_LABELS, type Payment } from '@study-shack/shared';
import { formatDate, formatDateTime } from '../../lib/dates.ts';
import { formatInr } from '../../lib/format.ts';
import { PhotoGallery } from '../courses/photo-gallery.tsx';
import { DownloadButton, receiptFileName } from './download.tsx';
import { PaymentStatusBadge } from './fee-status.tsx';

interface PaymentDetailsProps {
  payment: Payment;
  // Whose payment it is, for the screenshot's name: "Meera Sharma".
  payerName: string;
  // Hide the receipt button where the screen offers it elsewhere.
  withReceipt?: boolean;
}

// One payment, as a list of facts: how it was paid, the transaction ID, the day, where
// it stands, and the screenshot and receipt if there are any.
export function PaymentDetails({ payment, payerName, withReceipt = true }: PaymentDetailsProps) {
  return (
    <div className="grid gap-4">
      <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-5 gap-y-2.5 text-sm">
        <dt className="text-ink-muted">Status</dt>
        <dd>
          <PaymentStatusBadge status={payment.status} />
        </dd>
        <dt className="text-ink-muted">Amount</dt>
        <dd className="font-medium text-ink tabular-nums">{formatInr(payment.amount)}</dd>
        <dt className="text-ink-muted">Paid by</dt>
        <dd className="text-ink">{PAYMENT_MODE_LABELS[payment.mode]}</dd>
        {payment.transactionId ? (
          <>
            <dt className="text-ink-muted">Transaction ID</dt>
            <dd className="font-medium break-all text-ink tabular-nums">{payment.transactionId}</dd>
          </>
        ) : null}
        <dt className="text-ink-muted">Paid on</dt>
        <dd className="text-ink">{formatDate(payment.paidOn)}</dd>
        <dt className="text-ink-muted">{payment.mode === 'cash' ? 'Recorded' : 'Reported'}</dt>
        <dd className="text-ink">{formatDateTime(payment.submittedAt)}</dd>
        {payment.verifiedAt && payment.mode === 'upi' ? (
          <>
            <dt className="text-ink-muted">Verified</dt>
            <dd className="text-ink">{formatDateTime(payment.verifiedAt)}</dd>
          </>
        ) : null}
        {payment.receiptNo ? (
          <>
            <dt className="text-ink-muted">Receipt</dt>
            <dd className="font-medium text-ink">{payment.receiptNo}</dd>
          </>
        ) : null}
        {payment.note ? (
          <>
            <dt className="text-ink-muted">Note</dt>
            <dd className="break-words text-ink">{payment.note}</dd>
          </>
        ) : null}
        {payment.rejectReason ? (
          <>
            <dt className="text-ink-muted">Reason</dt>
            <dd className="break-words text-ink">{payment.rejectReason}</dd>
          </>
        ) : null}
      </dl>

      {payment.screenshot ? (
        <PhotoGallery
          photos={[{ key: payment.id, ...payment.screenshot }]}
          title={`Payment screenshot from ${payerName}`}
          className="grid w-28 grid-cols-1 sm:grid-cols-1 lg:grid-cols-1"
        />
      ) : null}

      {withReceipt && payment.receiptNo && payment.receiptUrl ? (
        <div>
          <DownloadButton
            size="sm"
            path={payment.receiptUrl}
            fileName={receiptFileName(payment.receiptNo)}
          >
            Download receipt
          </DownloadButton>
        </div>
      ) : null}
    </div>
  );
}
