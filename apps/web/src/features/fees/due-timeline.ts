import type { FeeDue } from '@study-shack/shared';
import type { TimelineStep } from '../../components/ui/timeline.tsx';
import { formatDate, formatDateTime } from '../../lib/dates.ts';

// The steps a fee goes through, for the timeline on the pay screen and in the admin's
// drawer: reminder sent → payment submitted → verified. The wording of what happens
// next depends on who is reading.
export function dueTimeline(due: FeeDue, viewer: 'student' | 'admin'): TimelineStep[] {
  const payment = due.payment;
  const sent: TimelineStep = {
    id: 'sent',
    title: 'Fee reminder sent',
    detail: formatDateTime(due.createdAt),
    state: 'done',
  };

  if (due.status === 'cancelled') {
    return [
      sent,
      {
        id: 'cancelled',
        title: 'Fee cancelled',
        detail: 'Nothing needs to be paid.',
        state: 'problem',
      },
    ];
  }

  if (due.status === 'paid' && payment?.mode === 'cash') {
    return [
      sent,
      {
        id: 'cash',
        title: 'Paid in cash',
        detail: `${formatDate(payment.paidOn)}${payment.receiptNo ? ` · receipt ${payment.receiptNo}` : ''}`,
        state: 'done',
      },
    ];
  }

  if (due.status === 'pending') {
    const rejected = payment?.status === 'rejected';
    return [
      sent,
      rejected
        ? {
            id: 'submitted',
            title: 'Payment not accepted',
            detail:
              viewer === 'student'
                ? `${payment.rejectReason ?? 'The payment could not be found.'} Check the details and send them again.`
                : (payment.rejectReason ?? 'No reason was recorded.'),
            state: 'problem',
          }
        : {
            id: 'submitted',
            title: 'Payment submitted',
            detail:
              viewer === 'student'
                ? 'Pay by UPI, then enter the transaction ID here.'
                : 'Waiting for the family to pay.',
            state: 'current',
          },
      { id: 'verified', title: 'Verified by the teacher', state: 'upcoming' },
    ];
  }

  const submitted: TimelineStep = {
    id: 'submitted',
    title: 'Payment submitted',
    detail: payment
      ? `${formatDateTime(payment.submittedAt)}${payment.transactionId ? ` · ${payment.transactionId}` : ''}`
      : undefined,
    state: 'done',
  };

  if (due.status === 'submitted') {
    return [
      sent,
      submitted,
      {
        id: 'verified',
        title: 'Verified by the teacher',
        detail:
          viewer === 'student'
            ? 'The teacher is checking it against the bank. This page updates by itself.'
            : 'Check your bank, then verify the payment or say why not.',
        state: 'current',
      },
    ];
  }

  return [
    sent,
    submitted,
    {
      id: 'verified',
      title: 'Verified by the teacher',
      detail: payment?.verifiedAt
        ? `${formatDateTime(payment.verifiedAt)}${payment.receiptNo ? ` · receipt ${payment.receiptNo}` : ''}`
        : undefined,
      state: 'done',
    },
  ];
}
