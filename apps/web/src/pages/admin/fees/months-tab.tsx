import { CalendarRange } from 'lucide-react';
import { useState } from 'react';
import { formatFeePeriod, type FeeMonth } from '@study-shack/shared';
import {
  ButtonLink,
  DataTable,
  Select,
  type Column,
  type SelectOption,
} from '../../../components/ui/index.ts';
import { useBranchChoices } from '../../../features/courses/course-queries.ts';
import { useFeeMonths } from '../../../features/fees/fee-queries.ts';
import { ApiError } from '../../../lib/api-client.ts';
import { formatInr, formatNumber } from '../../../lib/format.ts';

const EVERY = 'every';
const SPANS: ReadonlyArray<SelectOption> = [
  { value: '6', label: 'The last 6 months' },
  { value: '12', label: 'The last 12 months' },
  { value: '24', label: 'The last 24 months' },
];

// How much of a month's fees has come in, as a number and a meter. The number carries
// the meaning; the meter repeats it, so the rows can be compared at a glance.
function CollectedShare({ month }: { month: FeeMonth }) {
  const share = month.billed === 0 ? 0 : Math.min(1, month.collected / month.billed);
  return (
    <div className="flex items-center justify-end gap-3 md:justify-start">
      <div aria-hidden="true" className="h-2 w-24 overflow-hidden rounded-sm bg-surface-sunken">
        {/* Full width and scaled, so only transform changes when a payment comes in. */}
        <div
          className="h-full origin-left rounded-r-sm bg-brand transition-transform duration-300 ease-out-expo"
          style={{ transform: `scaleX(${share})` }}
        />
      </div>
      <span className="w-11 text-right text-ink tabular-nums">{Math.round(share * 100)}%</span>
    </div>
  );
}

const columns: ReadonlyArray<Column<FeeMonth>> = [
  {
    id: 'month',
    header: 'Month',
    primary: true,
    cell: (row) => (
      <>
        {formatFeePeriod(row.month)}
        <span className="block text-sm font-normal text-ink-muted">
          {row.dues === 1 ? '1 fee' : `${formatNumber(row.dues)} fees`}
        </span>
      </>
    ),
  },
  {
    id: 'billed',
    header: 'Asked for',
    align: 'right',
    cell: (row) => <span className="tabular-nums">{formatInr(row.billed)}</span>,
  },
  {
    id: 'collected',
    header: 'Collected',
    align: 'right',
    cell: (row) => <span className="tabular-nums">{formatInr(row.collected)}</span>,
  },
  {
    id: 'outstanding',
    header: 'Still open',
    align: 'right',
    cell: (row) => <span className="tabular-nums">{formatInr(row.outstanding)}</span>,
  },
  { id: 'share', header: 'Share collected', cell: (row) => <CollectedShare month={row} /> },
];

// Month by month: what was asked for, what has come in and what is still open.
// Cancelled fees are left out of every figure.
export function MonthsTab() {
  const [branchId, setBranchId] = useState('');
  const [span, setSpan] = useState('6');
  const months = useFeeMonths(branchId, Number(span));
  const branches = useBranchChoices();

  const branchOptions: SelectOption[] = [
    { value: EVERY, label: 'Every branch' },
    ...(branches.data ?? []).map((branch) => ({
      value: branch.id,
      label: `${branch.name}, ${branch.address.city}`,
    })),
  ];

  return (
    <div className="grid max-w-5xl gap-5 pt-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:max-w-2xl">
        <Select
          label="Branch"
          value={branchId === '' ? EVERY : branchId}
          onChange={(value) => setBranchId(value === EVERY ? '' : value)}
          options={branchOptions}
        />
        <Select label="Show" value={span} onChange={setSpan} options={SPANS} />
      </div>
      <DataTable
        caption="Fees month by month"
        columns={columns}
        // The API lists the oldest month first; the newest is the one she wants on top.
        rows={months.data ? [...months.data].reverse() : undefined}
        getRowId={(row) => row.month}
        isLoading={months.isPending}
        error={
          months.isError
            ? months.error instanceof ApiError
              ? months.error.message
              : 'The months could not load.'
            : null
        }
        onRetry={() => void months.refetch()}
        empty={{
          icon: CalendarRange,
          title: 'No fees in these months',
          description: 'Once you send fee reminders, each month shows here with what has come in.',
          action: <ButtonLink to="/admin/fees/remind">Send a fee reminder</ButtonLink>,
        }}
      />
      <p className="text-sm leading-6 text-ink-muted">
        A fee belongs to the month it is for, or to the month of its due date when it is not a
        monthly fee. “Collected” counts verified payments and cash; a payment still being checked
        counts as open.
      </p>
    </div>
  );
}
