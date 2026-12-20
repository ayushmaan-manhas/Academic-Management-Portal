import {
  AlarmClock,
  BellRing,
  CircleCheck,
  FolderOpen,
  Hourglass,
  IndianRupee,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import type { AdminFeeDue } from '@study-shack/shared';
import {
  Button,
  ButtonLink,
  ChoiceChips,
  DataTable,
  Input,
  Notice,
  Pagination,
  Select,
  type ChipOption,
  type Column,
  type SelectOption,
} from '../../../components/ui/index.ts';
import { BulkBar } from '../../../components/ui/bulk-bar.tsx';
import { Combobox, type ComboboxOption } from '../../../components/ui/combobox.tsx';
import { StatTile } from '../../../components/ui/stat-tile.tsx';
import { useBranchChoices } from '../../../features/courses/course-queries.ts';
import { monthChoices } from '../../../features/fees/fee-months.ts';
import {
  DUE_PAGE_SIZE,
  useAdminDues,
  useDueTotals,
  type DueSearch,
} from '../../../features/fees/fee-queries.ts';
import { FeeDueStatusBadge } from '../../../features/fees/fee-status.tsx';
import { useCourseChoices } from '../../../features/students/student-queries.ts';
import { ApiError } from '../../../lib/api-client.ts';
import { formatDate } from '../../../lib/dates.ts';
import { formatInr, formatInrWhole } from '../../../lib/format.ts';
import { RemindDialog } from './due-dialogs.tsx';
import { DueDrawer } from './due-drawer.tsx';

type StatusFilter = DueSearch['status'] | 'all';

const STATUS_FILTERS: ReadonlyArray<ChipOption<StatusFilter>> = [
  { value: 'all', label: 'All' },
  { value: 'pending', label: 'To pay' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'submitted', label: 'Being checked' },
  { value: 'paid', label: 'Paid' },
  { value: 'cancelled', label: 'Cancelled' },
];

// A Select needs a value for "no filter"; '' means "nothing chosen yet" to it.
const EVERY = 'every';
const MONTH_OPTIONS: ReadonlyArray<SelectOption> = [
  { value: EVERY, label: 'Every month' },
  ...monthChoices(12, 3),
];

const NO_FILTERS: DueSearch = {
  q: '',
  branchId: '',
  courseId: '',
  studentId: '',
  month: '',
  status: '',
  page: 1,
};

const fees = (count: number): string => (count === 1 ? '1 fee' : `${count} fees`);

// Every fee the academy has asked for, with filters, the sums above the list, and
// "Remind unpaid" for the rows that are chosen.
export function DuesTab() {
  const [text, setText] = useState('');
  // The dashboard's "Overdue fees" tile opens this list with "?show=overdue". The address
  // is read once, as the list opens; after that the filters are the ones on screen.
  const [params] = useSearchParams();
  const [search, setSearch] = useState<DueSearch>(() =>
    params.get('show') === 'overdue' ? { ...NO_FILTERS, status: 'overdue' } : NO_FILTERS,
  );
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  // The fee in the drawer, and the fees in the reminder dialog. Each is kept after its
  // panel closes, so the panel still shows them while it animates away.
  const [viewed, setViewed] = useState<AdminFeeDue | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [remindIds, setRemindIds] = useState<string[]>([]);
  const [reminding, setReminding] = useState(false);

  const dues = useAdminDues(search);
  const { q, branchId, courseId, studentId, month } = search;
  const totals = useDueTotals({ q, branchId, courseId, studentId, month });
  const branches = useBranchChoices();
  const courses = useCourseChoices();
  const total = dues.data?.meta.total ?? 0;

  // A new filter shows other rows, so the chosen ones are let go.
  const change = (changed: Partial<DueSearch>): void => {
    setSearch((current) => ({ ...current, ...changed, page: 1 }));
    setSelected(new Set());
  };

  const branchOptions: SelectOption[] = [
    { value: EVERY, label: 'Every branch' },
    ...(branches.data ?? []).map((branch) => ({
      value: branch.id,
      label: `${branch.name}, ${branch.address.city}`,
    })),
  ];
  const courseOptions: ComboboxOption[] = (courses.data ?? []).map((course) => ({
    value: course.id,
    label: course.name,
    keywords: [course.subject, `class ${course.classLevel}`],
  }));

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    change({ q: text.trim() });
  };
  const showEverything = (): void => {
    setText('');
    setSearch(NO_FILTERS);
    setSelected(new Set());
  };
  const open = (due: AdminFeeDue): void => {
    setViewed(due);
    setDrawerOpen(true);
  };

  const narrowed =
    search.q !== '' ||
    search.branchId !== '' ||
    search.courseId !== '' ||
    search.month !== '' ||
    search.status !== '';

  const columns: ReadonlyArray<Column<AdminFeeDue>> = [
    {
      id: 'student',
      header: 'Student',
      primary: true,
      cell: (row) => (
        <button
          type="button"
          onClick={() => open(row)}
          className="rounded-sm text-left font-medium text-ink underline-offset-4 hover:underline"
        >
          {row.student.name}
          <span className="block text-sm font-normal text-ink-muted">
            {row.student.admissionNo ?? 'No admission number'} · {row.student.branchName}
          </span>
        </button>
      ),
    },
    { id: 'fee', header: 'Fee', cell: (row) => <span className="break-words">{row.label}</span> },
    {
      id: 'amount',
      header: 'Amount',
      align: 'right',
      cell: (row) => <span className="tabular-nums">{formatInr(row.amount)}</span>,
    },
    { id: 'due', header: 'Due date', cell: (row) => formatDate(row.dueDate) },
    {
      id: 'status',
      header: 'Status',
      cell: (row) => <FeeDueStatusBadge status={row.status} overdue={row.overdue} />,
    },
    {
      id: 'actions',
      header: 'Actions',
      align: 'right',
      cell: (row) => (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => open(row)}
          leftIcon={<FolderOpen aria-hidden="true" className="size-4" strokeWidth={1.5} />}
        >
          Open
          <span className="sr-only">
            : {row.label}, {row.student.name}
          </span>
        </Button>
      ),
    },
  ];

  const sums = totals.data;
  const tile = (status: DueSearch['status']) => ({
    pressed: search.status === status,
    onClick: () => change({ status: search.status === status ? '' : status }),
  });

  return (
    <div className="grid gap-6 pt-5">
      {totals.isError ? (
        <Notice tone="danger">The totals could not load. The list below is still right.</Notice>
      ) : (
        <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
          <StatTile
            label="To pay"
            icon={Wallet}
            value={sums ? formatInrWhole(sums.pending.amount) : undefined}
            detail={sums ? fees(sums.pending.count) : null}
            {...tile('pending')}
          />
          <StatTile
            label="Overdue"
            icon={AlarmClock}
            value={sums ? formatInrWhole(sums.overdue.amount) : undefined}
            detail={sums ? `${fees(sums.overdue.count)}, part of “to pay”` : null}
            {...tile('overdue')}
          />
          <StatTile
            label="Being checked"
            icon={Hourglass}
            value={sums ? formatInrWhole(sums.submitted.amount) : undefined}
            detail={sums ? fees(sums.submitted.count) : null}
            {...tile('submitted')}
          />
          <StatTile
            label="Paid"
            icon={CircleCheck}
            value={sums ? formatInrWhole(sums.paid.amount) : undefined}
            detail={sums ? fees(sums.paid.count) : null}
            {...tile('paid')}
          />
        </div>
      )}

      <div className="grid gap-4">
        <ChoiceChips
          label="Show"
          options={STATUS_FILTERS}
          value={search.status === '' ? 'all' : search.status}
          onChange={(status) => change({ status: status === 'all' ? '' : status })}
        />
        <form onSubmit={handleSubmit} noValidate className="flex max-w-xl items-start gap-2">
          <Input
            label="Search"
            hint="A student’s name or admission number"
            value={text}
            onChange={(event) => setText(event.currentTarget.value)}
            inputMode="search"
            enterKeyHint="search"
            className="min-w-0 flex-1"
          />
          <Button type="submit" variant="secondary" className="h-14 px-4" aria-label="Search">
            <Search aria-hidden="true" className="size-5" strokeWidth={1.5} />
          </Button>
          {search.q ? (
            <Button
              variant="ghost"
              className="h-14 px-4"
              aria-label="Clear the search"
              onClick={() => {
                setText('');
                change({ q: '' });
              }}
            >
              <X aria-hidden="true" className="size-5" strokeWidth={1.5} />
            </Button>
          ) : null}
        </form>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Select
            label="Month"
            value={search.month === '' ? EVERY : search.month}
            onChange={(value) => change({ month: value === EVERY ? '' : value })}
            options={MONTH_OPTIONS}
          />
          <Select
            label="Branch"
            value={search.branchId === '' ? EVERY : search.branchId}
            onChange={(value) => change({ branchId: value === EVERY ? '' : value })}
            options={branchOptions}
          />
          <Combobox
            label="Course"
            value={search.courseId}
            onChange={(value) => change({ courseId: value })}
            options={courseOptions}
            emptyText="No course matches"
            hint="Students who are in this course now"
          />
        </div>
      </div>

      <DataTable
        caption="Fees"
        columns={columns}
        rows={dues.data?.items}
        getRowId={(row) => row.id}
        isLoading={dues.isPending}
        error={
          dues.isError
            ? dues.error instanceof ApiError
              ? dues.error.message
              : 'The fees could not load.'
            : null
        }
        onRetry={() => void dues.refetch()}
        selection={{
          selected,
          onChange: setSelected,
          // Only a fee that is still to pay can be reminded about.
          canSelect: (row) => row.status === 'pending',
          label: (row) => `Choose ${row.label}, ${row.student.name}`,
        }}
        empty={
          narrowed
            ? {
                icon: Search,
                title: 'No fee matches these choices',
                description: 'Change the search or the filters, or show every fee.',
                action: (
                  <Button variant="secondary" onClick={showEverything}>
                    Show every fee
                  </Button>
                ),
              }
            : {
                icon: IndianRupee,
                title: 'No fees yet',
                description:
                  'Send a fee reminder to create this month’s fees. Each student gets theirs with the amount, the due date and how to pay.',
                action: <ButtonLink to="/admin/fees/remind">Send a fee reminder</ButtonLink>,
              }
        }
      />

      {total > DUE_PAGE_SIZE ? (
        <Pagination
          page={search.page}
          limit={DUE_PAGE_SIZE}
          total={total}
          onPageChange={(page) => {
            setSearch((current) => ({ ...current, page }));
            setSelected(new Set());
          }}
        />
      ) : null}

      <BulkBar count={selected.size} noun="fee" onClear={() => setSelected(new Set())}>
        <Button
          size="sm"
          onClick={() => {
            setRemindIds([...selected]);
            setReminding(true);
          }}
          leftIcon={<BellRing aria-hidden="true" className="size-4" strokeWidth={1.5} />}
        >
          Remind unpaid
        </Button>
      </BulkBar>

      <RemindDialog
        dueIds={remindIds}
        open={reminding}
        onClose={() => setReminding(false)}
        onSent={() => setSelected(new Set())}
      />
      <DueDrawer due={viewed} open={drawerOpen} onClose={() => setDrawerOpen(false)} />
    </div>
  );
}
