import { zodResolver } from '@hookform/resolvers/zod';
import { Banknote, BellRing, Save } from 'lucide-react';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  cashPaymentSchema,
  feeDueCancelSchema,
  feeDueUpdateSchema,
  type AdminFeeDue,
  type CashPaymentFormValues,
  type CashPaymentInput,
  type FeeDueCancelInput,
  type FeeDueUpdateFormValues,
  type FeeDueUpdateInput,
} from '@study-shack/shared';
import {
  Button,
  DatePicker,
  Dialog,
  MoneyInput,
  Notice,
  Switch,
  Textarea,
  toast,
} from '../../../components/ui/index.ts';
import {
  useCancelDue,
  useRecordCash,
  useRemindDues,
  useUpdateDue,
} from '../../../features/fees/fee-queries.ts';
import { ApiError, applyFieldErrors } from '../../../lib/api-client.ts';
import { todayInIst } from '../../../lib/dates.ts';
import { formatInr } from '../../../lib/format.ts';
import { useOpenKey } from '../../../lib/use-open-key.ts';

interface DueDialogProps {
  due: AdminFeeDue;
  open: boolean;
  onClose: () => void;
}

// A form inside a dialog: it must not hand its submit on to a form the dialog sits in.
function DialogForm({
  id,
  onSubmit,
  children,
}: {
  id: string;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  children: ReactNode;
}) {
  return (
    <form
      id={id}
      onSubmit={(event) => {
        event.stopPropagation();
        onSubmit(event);
      }}
      noValidate
      className="grid gap-4"
    >
      {children}
    </form>
  );
}

// ---------- Change the amount or the due date ----------

interface DueFormProps<Change> {
  due: AdminFeeDue;
  formId: string;
  // The request, owned by the dialog so its button can show that it is running.
  change: Change;
  onDone: () => void;
}

function EditForm({
  due,
  formId,
  change: update,
  onDone,
}: DueFormProps<ReturnType<typeof useUpdateDue>>) {
  const [problem, setProblem] = useState<string | null>(null);
  const {
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<FeeDueUpdateFormValues, unknown, FeeDueUpdateInput>({
    resolver: zodResolver(feeDueUpdateSchema),
    defaultValues: { amount: due.amount, dueDate: due.dueDate },
  });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      await update.mutateAsync(values);
      toast.success('Fee changed');
      onDone();
    } catch (error) {
      setProblem(
        applyFieldErrors(error, ['amount', 'dueDate'], (field, issue) => setError(field, issue)),
      );
    }
  });

  return (
    <DialogForm id={formId} onSubmit={(event) => void submit(event)}>
      {problem ? (
        <Notice tone="danger" title="The fee was not changed">
          {problem}
        </Notice>
      ) : null}
      <Controller
        control={control}
        name="amount"
        render={({ field }) => (
          <MoneyInput
            label="Amount (₹)"
            value={typeof field.value === 'number' ? field.value : null}
            onChange={field.onChange}
            error={errors.amount?.message}
          />
        )}
      />
      <Controller
        control={control}
        name="dueDate"
        render={({ field }) => (
          <DatePicker
            label="Due date"
            value={field.value}
            onChange={field.onChange}
            error={errors.dueDate?.message}
          />
        )}
      />
    </DialogForm>
  );
}

export function EditDueDialog({ due, open, onClose }: DueDialogProps) {
  const formId = useId();
  const key = useOpenKey(open);
  const update = useUpdateDue(due.id);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Change this fee"
      description={`${due.label}, for ${due.student.name}. The student sees the new amount at once.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            loading={update.isPending}
            leftIcon={<Save aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Save
          </Button>
        </>
      }
    >
      <EditForm key={key} due={due} formId={formId} change={update} onDone={onClose} />
    </Dialog>
  );
}

// ---------- Cancel the fee ----------

function CancelForm({
  formId,
  change: cancel,
  onDone,
}: DueFormProps<ReturnType<typeof useCancelDue>>) {
  const [problem, setProblem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<{ reason?: string | undefined }, unknown, FeeDueCancelInput>({
    resolver: zodResolver(feeDueCancelSchema),
    defaultValues: { reason: '' },
  });

  const submit = handleSubmit(async ({ reason }) => {
    setProblem(null);
    try {
      await cancel.mutateAsync(reason);
      toast.success('Fee cancelled');
      onDone();
    } catch (error) {
      setProblem(applyFieldErrors(error, ['reason'], (field, issue) => setError(field, issue)));
    }
  });

  return (
    <DialogForm id={formId} onSubmit={(event) => void submit(event)}>
      {problem ? (
        <Notice tone="danger" title="The fee was not cancelled">
          {problem}
        </Notice>
      ) : null}
      <Textarea
        label="Reason (optional)"
        rows={3}
        hint="For your own records. It is kept with the fee."
        error={errors.reason?.message}
        {...register('reason')}
      />
    </DialogForm>
  );
}

export function CancelDueDialog({ due, open, onClose }: DueDialogProps) {
  const formId = useId();
  const key = useOpenKey(open);
  const cancel = useCancelDue(due.id);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Cancel this fee?"
      description={`${due.label} (${formatInr(due.amount)}) for ${due.student.name} will no longer be asked for. It stays on record as cancelled${due.feeType === 'monthly' ? ', and you can send a new fee for the same month' : ''}.`}
      footer={
        <>
          <Button variant="ghost" data-autofocus onClick={onClose}>
            Keep the fee
          </Button>
          <Button type="submit" form={formId} variant="danger" loading={cancel.isPending}>
            Cancel the fee
          </Button>
        </>
      }
    >
      <CancelForm key={key} due={due} formId={formId} change={cancel} onDone={onClose} />
    </Dialog>
  );
}

// ---------- Cash received ----------

function CashForm({
  formId,
  change: record,
  onDone,
}: DueFormProps<ReturnType<typeof useRecordCash>>) {
  const [problem, setProblem] = useState<string | null>(null);
  const today = todayInIst();
  const {
    control,
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<CashPaymentFormValues, unknown, CashPaymentInput>({
    resolver: zodResolver(cashPaymentSchema),
    defaultValues: { paidOn: today, note: '' },
  });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      const saved = await record.mutateAsync(values);
      toast.success(
        `Cash recorded${saved.payment?.receiptNo ? `: receipt ${saved.payment.receiptNo}` : ''}`,
      );
      onDone();
    } catch (error) {
      setProblem(
        applyFieldErrors(error, ['paidOn', 'note'], (field, issue) => setError(field, issue)),
      );
    }
  });

  return (
    <DialogForm id={formId} onSubmit={(event) => void submit(event)}>
      {problem ? (
        <Notice tone="danger" title="The cash was not recorded">
          {problem}
        </Notice>
      ) : null}
      <Controller
        control={control}
        name="paidOn"
        render={({ field }) => (
          <DatePicker
            label="Received on"
            value={field.value}
            onChange={field.onChange}
            max={today}
            error={errors.paidOn?.message}
          />
        )}
      />
      <Textarea
        label="Note (optional)"
        rows={2}
        hint="Such as who handed it over. It is printed on the receipt."
        error={errors.note?.message}
        {...register('note')}
      />
    </DialogForm>
  );
}

export function CashDialog({ due, open, onClose }: DueDialogProps) {
  const formId = useId();
  const key = useOpenKey(open);
  const record = useRecordCash(due.id);
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Record ${formatInr(due.amount)} in cash?`}
      description={`${due.label}, from ${due.student.name}. The fee is marked paid and gets a receipt number, and this cannot be undone.`}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            type="submit"
            form={formId}
            loading={record.isPending}
            leftIcon={<Banknote aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Record cash
          </Button>
        </>
      }
    >
      <CashForm key={key} due={due} formId={formId} change={record} onDone={onClose} />
    </Dialog>
  );
}

// ---------- Remind again ----------

interface RemindDialogProps {
  // The dues to remind about. Kept by the caller while the dialog animates away.
  dueIds: ReadonlyArray<string>;
  open: boolean;
  onClose: () => void;
  // Called after the reminders went out, e.g. to clear the chosen rows.
  onSent?: () => void;
}

const fees = (count: number): string => (count === 1 ? '1 fee' : `${count} fees`);
const families = (count: number): string => (count === 1 ? '1 student' : `${count} students`);

// "Remind unpaid": each student gets one message about the fees they still owe.
export function RemindDialog({ dueIds, open, onClose, onSent }: RemindDialogProps) {
  const remind = useRemindDues();
  const [sendEmail, setSendEmail] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const key = useOpenKey(open);
  const [shownFor, setShownFor] = useState(key);
  if (shownFor !== key) {
    setShownFor(key);
    setSendEmail(false);
    setProblem(null);
  }

  const send = (): void => {
    setProblem(null);
    remind.mutate(
      { dueIds: [...dueIds], sendEmail },
      {
        onSuccess: (result) => {
          toast.success(
            result.reminded === 0
              ? 'Nobody needed a reminder'
              : `Reminded ${families(result.reminded)}`,
            {
              description:
                result.skipped > 0
                  ? `${fees(result.skipped)} left out: no longer waiting to be paid.`
                  : undefined,
            },
          );
          onSent?.();
          onClose();
        },
        onError: (error) =>
          setProblem(
            error instanceof ApiError ? error.message : 'That did not work. Check your connection.',
          ),
      },
    );
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Send a reminder about ${fees(dueIds.length)}?`}
      description="Each student gets one notification listing what they still owe, with a link to the pay screen."
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            data-autofocus
            loading={remind.isPending}
            onClick={send}
            leftIcon={<BellRing aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Send reminder
          </Button>
        </>
      }
    >
      <div className="grid gap-4">
        {problem ? <Notice tone="danger">{problem}</Notice> : null}
        <Switch
          label="Also send it by email"
          description="To each student’s address and the parent’s, where we have one."
          checked={sendEmail}
          onChange={(event) => setSendEmail(event.currentTarget.checked)}
        />
      </div>
    </Dialog>
  );
}
