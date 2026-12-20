import { zodResolver } from '@hookform/resolvers/zod';
import { CircleCheck, CircleX } from 'lucide-react';
import { useId, useState } from 'react';
import { useForm } from 'react-hook-form';
import { paymentRejectSchema, type PaymentRejectInput } from '@study-shack/shared';
import { Button, Dialog, Notice, Textarea, toast } from '../../../components/ui/index.ts';
import { useRejectPayment, useVerifyPayment } from '../../../features/fees/fee-queries.ts';
import { ApiError, applyFieldErrors } from '../../../lib/api-client.ts';
import { formatInr } from '../../../lib/format.ts';
import { useOpenKey } from '../../../lib/use-open-key.ts';

// What the dialogs need to know about the payment being decided.
export interface PaymentToDecide {
  id: string;
  amount: number;
  transactionId: string | null;
  studentName: string;
}

interface DecisionProps {
  payment: PaymentToDecide | null;
  open: boolean;
  onClose: () => void;
}

// The payment to show: the one given, or the last one given. Once a payment is decided
// it stops being "to decide", but the dialog still shows it while it animates away.
function useLastPayment(payment: PaymentToDecide | null): PaymentToDecide | null {
  const [last, setLast] = useState(payment);
  if (payment && payment.id !== last?.id) setLast(payment);
  return payment ?? last;
}

// "The money is in my bank": marks the fee paid and gives the payment its receipt
// number. It cannot be undone, so it asks first.
export function VerifyDialog({ payment: given, open, onClose }: DecisionProps) {
  const payment = useLastPayment(given);
  const verify = useVerifyPayment();
  const [problem, setProblem] = useState<string | null>(null);
  const key = useOpenKey(open);
  const [shownFor, setShownFor] = useState(key);
  if (shownFor !== key) {
    setShownFor(key);
    setProblem(null);
  }

  const confirm = (): void => {
    if (!payment) return;
    setProblem(null);
    verify.mutate(payment.id, {
      onSuccess: (verified) => {
        toast.success(`Payment verified${verified.receiptNo ? `: ${verified.receiptNo}` : ''}`, {
          description: `${payment.studentName} can download the receipt now.`,
        });
        onClose();
      },
      onError: (error) =>
        setProblem(
          error instanceof ApiError ? error.message : 'That did not work. Check your connection.',
        ),
    });
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={payment ? `Verify ${formatInr(payment.amount)} from ${payment.studentName}?` : ''}
      description="Do this once you have seen the money in your bank. The fee is marked paid and gets a receipt number, and this cannot be undone."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Not yet
          </Button>
          <Button
            data-autofocus
            loading={verify.isPending}
            onClick={confirm}
            leftIcon={<CircleCheck aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Verify payment
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {problem ? <Notice tone="danger">{problem}</Notice> : null}
        {payment?.transactionId ? (
          <p className="text-sm text-ink-muted">
            Transaction ID{' '}
            <span className="font-medium break-all text-ink tabular-nums">
              {payment.transactionId}
            </span>
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

function RejectForm({
  payment,
  formId,
  reject,
  onDone,
}: {
  payment: PaymentToDecide;
  formId: string;
  reject: ReturnType<typeof useRejectPayment>;
  onDone: () => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<PaymentRejectInput>({
    resolver: zodResolver(paymentRejectSchema),
    defaultValues: { reason: '' },
  });

  const submit = handleSubmit(async ({ reason }) => {
    setProblem(null);
    try {
      await reject.mutateAsync({ id: payment.id, reason });
      toast.success(`${payment.studentName} was asked to pay again`);
      onDone();
    } catch (error) {
      setProblem(applyFieldErrors(error, ['reason'], (field, issue) => setError(field, issue)));
    }
  });

  return (
    <form
      id={formId}
      onSubmit={(event) => {
        // Keeps the submit from reaching a form the dialog may sit inside.
        event.stopPropagation();
        void submit(event);
      }}
      noValidate
      className="grid gap-4"
    >
      {problem ? (
        <Notice tone="danger" title="The payment was not rejected">
          {problem}
        </Notice>
      ) : null}
      <Textarea
        label="Reason"
        rows={3}
        data-autofocus
        hint="The family reads this, so say what to fix: “The transaction ID does not match any payment I received.”"
        error={errors.reason?.message}
        {...register('reason')}
      />
    </form>
  );
}

// "I cannot find this payment": the fee goes back to "to pay", the family is told
// why, and the transaction ID is free to be entered again.
export function RejectPaymentDialog({ payment: given, open, onClose }: DecisionProps) {
  const payment = useLastPayment(given);
  const reject = useRejectPayment();
  const formId = useId();
  const key = useOpenKey(open);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={payment ? `Not accept ${payment.studentName}’s payment?` : ''}
      description="The fee goes back to “to pay”, and the family gets your reason so they can send the right details."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Keep it waiting
          </Button>
          <Button
            type="submit"
            form={formId}
            variant="danger"
            loading={reject.isPending}
            leftIcon={<CircleX aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Do not accept
          </Button>
        </>
      }
    >
      {payment ? (
        <RejectForm key={key} payment={payment} formId={formId} reject={reject} onDone={onClose} />
      ) : null}
    </Dialog>
  );
}
