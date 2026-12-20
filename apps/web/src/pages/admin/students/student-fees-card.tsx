import { zodResolver } from '@hookform/resolvers/zod';
import { Banknote, BellRing, FileText, IndianRupee } from 'lucide-react';
import { useId, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import {
  cashWithDueSchema,
  type AdminFeeDue,
  type AdminStudent,
  type CashWithDueFormValues,
  type CashWithDueInput,
  type FeeType,
} from '@study-shack/shared';
import {
  Button,
  ButtonLink,
  Card,
  ChoiceChips,
  DatePicker,
  Dialog,
  EmptyState,
  Input,
  MoneyInput,
  Notice,
  Pagination,
  Select,
  Skeleton,
  SkeletonGroup,
  Textarea,
  toast,
  type ChipOption,
} from '../../../components/ui/index.ts';
import { currentPeriod, monthChoices } from '../../../features/fees/fee-months.ts';
import { useAdminDues, useRecordCashWithDue } from '../../../features/fees/fee-queries.ts';
import { FeeDueStatusBadge } from '../../../features/fees/fee-status.tsx';
import { StatementDialog } from '../../../features/fees/statement-dialog.tsx';
import { applyFieldErrors } from '../../../lib/api-client.ts';
import { formatDate, todayInIst } from '../../../lib/dates.ts';
import { formatInr } from '../../../lib/format.ts';
import { useOpenKey } from '../../../lib/use-open-key.ts';
import { DueDrawer } from '../fees/due-drawer.tsx';

const PAGE_SIZE = 5;
const FEE_TYPES: ReadonlyArray<ChipOption<FeeType>> = [
  { value: 'monthly', label: 'Monthly fee' },
  { value: 'other', label: 'Another fee' },
];
const MONTH_OPTIONS = monthChoices(12, 3);
const CASH_FIELDS = ['period', 'label', 'amount', 'paidOn', 'note'] as const;

function CashForm({
  student,
  formId,
  record,
  onDone,
}: {
  student: AdminStudent;
  formId: string;
  record: ReturnType<typeof useRecordCashWithDue>;
  onDone: () => void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  const today = todayInIst();
  // What the student's courses add up to each month, as a starting amount.
  const monthly = student.enrollments
    .filter((item) => item.isActive)
    .reduce((sum, item) => sum + item.monthlyFee, 0);

  const {
    register,
    control,
    handleSubmit,
    setError,
    setValue,
    clearErrors,
    formState: { errors },
  } = useForm<CashWithDueFormValues, unknown, CashWithDueInput>({
    resolver: zodResolver(cashWithDueSchema),
    defaultValues: {
      feeType: 'monthly',
      period: currentPeriod(),
      label: '',
      ...(monthly > 0 ? { amount: monthly } : {}),
      paidOn: today,
      note: '',
    },
  });
  const feeType = useWatch({ control, name: 'feeType' });

  const submit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      const saved = await record.mutateAsync(values);
      toast.success(
        `Cash recorded${saved.payment?.receiptNo ? `: receipt ${saved.payment.receiptNo}` : ''}`,
      );
      onDone();
    } catch (error) {
      setProblem(applyFieldErrors(error, CASH_FIELDS, (field, issue) => setError(field, issue)));
    }
  });

  return (
    <form
      id={formId}
      onSubmit={(event) => {
        // The dialog sits inside the page; keep the submit from reaching another form.
        event.stopPropagation();
        void submit(event);
      }}
      noValidate
      className="grid gap-4"
    >
      {problem ? (
        <Notice tone="danger" title="The cash was not recorded">
          {problem}
        </Notice>
      ) : null}
      <ChoiceChips
        label="What is it for?"
        showLabel
        options={FEE_TYPES}
        value={feeType}
        onChange={(next) => {
          setValue('feeType', next);
          clearErrors(['period', 'label']);
        }}
      />
      {feeType === 'monthly' ? (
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
            />
          )}
        />
      ) : (
        <Input
          label="Name of the fee"
          autoComplete="off"
          hint="Such as “Exam fee”. It is printed on the receipt."
          error={errors.label?.message}
          {...register('label')}
        />
      )}
      <div className="grid gap-4 sm:grid-cols-2">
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
      </div>
      <Textarea
        label="Note (optional)"
        rows={2}
        hint="Such as who handed it over. It is printed on the receipt."
        error={errors.note?.message}
        {...register('note')}
      />
    </form>
  );
}

// Cash for a fee nobody had asked for: the fee and its payment are made together, and
// the receipt is ready at once.
function CashWithDueDialog({
  student,
  open,
  onClose,
}: {
  student: AdminStudent;
  open: boolean;
  onClose: () => void;
}) {
  const record = useRecordCashWithDue(student.id);
  const formId = useId();
  const key = useOpenKey(open);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={`Record cash from ${student.name}`}
      description="For a fee you have not sent a reminder for. To record cash for a fee in the list, open that fee instead."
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
      <CashForm key={key} student={student} formId={formId} record={record} onDone={onClose} />
    </Dialog>
  );
}

// A student's fees on their admin page: the fees asked for so far, newest first, and
// the three things the teacher does from here.
export function StudentFeesCard({ student }: { student: AdminStudent }) {
  const [page, setPage] = useState(1);
  const dues = useAdminDues({
    q: '',
    branchId: '',
    courseId: '',
    month: '',
    status: '',
    studentId: student.id,
    page,
    limit: PAGE_SIZE,
  });
  const [dialog, setDialog] = useState<'cash' | 'statement' | null>(null);
  const [viewed, setViewed] = useState<AdminFeeDue | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const total = dues.data?.meta.total ?? 0;
  const detail = [student.admissionNo, `${student.board}, class ${student.classLevel}`]
    .filter(Boolean)
    .join(' · ');

  return (
    <Card>
      <h3 className="font-display text-heading font-medium text-ink">Fees and payments</h3>
      <p className="mt-1 max-w-2xl text-sm leading-6 text-ink-muted">
        Every fee this student has been asked for. Open one to verify its payment, record cash,
        change it or download the receipt.
      </p>

      <div className="mt-5 flex flex-wrap gap-3">
        <ButtonLink
          to="/admin/fees/remind"
          state={{ student: { id: student.id, name: student.name, detail } }}
          variant="secondary"
          leftIcon={<BellRing aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Send a fee reminder
        </ButtonLink>
        <Button
          variant="secondary"
          onClick={() => setDialog('cash')}
          leftIcon={<Banknote aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Record cash
        </Button>
        <Button
          variant="secondary"
          onClick={() => setDialog('statement')}
          leftIcon={<FileText aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Statement
        </Button>
      </div>

      <div className="mt-5 border-t border-line pt-5">
        {dues.isPending ? (
          <SkeletonGroup label="Loading the fees" className="grid gap-3">
            <Skeleton className="h-14 rounded-control" />
            <Skeleton className="h-14 rounded-control" />
          </SkeletonGroup>
        ) : dues.isError ? (
          <Notice
            tone="danger"
            action={
              <Button variant="secondary" size="sm" onClick={() => void dues.refetch()}>
                Try again
              </Button>
            }
          >
            The fees could not load. Check your connection.
          </Notice>
        ) : dues.data.items.length === 0 ? (
          <EmptyState
            icon={IndianRupee}
            title="No fees yet"
            description="Nothing has been asked of this student. Send a fee reminder, or record cash they have handed over."
          />
        ) : (
          <ul aria-label={`Fees of ${student.name}`} className="grid gap-2">
            {dues.data.items.map((due) => (
              <li key={due.id}>
                <button
                  type="button"
                  onClick={() => {
                    setViewed(due);
                    setDrawerOpen(true);
                  }}
                  className="flex min-h-14 w-full flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-control border border-line bg-glass px-4 py-2.5 text-left transition-colors duration-150 hover:border-brand/60"
                >
                  <span className="min-w-0">
                    <span className="block font-medium break-words text-ink">{due.label}</span>
                    <span className="block text-sm text-ink-muted">
                      Due {formatDate(due.dueDate)}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    <span className="font-medium text-ink tabular-nums">
                      {formatInr(due.amount)}
                    </span>
                    <FeeDueStatusBadge status={due.status} overdue={due.overdue} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {total > PAGE_SIZE ? (
          <Pagination
            className="mt-4"
            page={page}
            limit={PAGE_SIZE}
            total={total}
            onPageChange={setPage}
          />
        ) : null}
      </div>

      <CashWithDueDialog
        student={student}
        open={dialog === 'cash'}
        onClose={() => setDialog(null)}
      />
      <StatementDialog
        open={dialog === 'statement'}
        onClose={() => setDialog(null)}
        path={`/admin/students/${student.id}/statement.pdf`}
        filePrefix={`fee-statement${student.admissionNo ? `-${student.admissionNo}` : ''}`}
        studentName={student.name}
      />
      <DueDrawer due={viewed} open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </Card>
  );
}
