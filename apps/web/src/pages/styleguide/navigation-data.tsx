import {
  AlarmClock,
  BellRing,
  BookOpen,
  CalendarCheck,
  CircleCheck,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { useState } from 'react';
import {
  Avatar,
  Badge,
  Button,
  DataTable,
  Pagination,
  Select,
  Stepper,
  Tabs,
  type BadgeTone,
  type Column,
  type SelectOption,
} from '../../components/ui/index.ts';
import { BulkBar } from '../../components/ui/bulk-bar.tsx';
import { StatTile } from '../../components/ui/stat-tile.tsx';
import { formatInr, formatInrWhole } from '../../lib/format.ts';
import { Example, Section } from './section.tsx';

interface StudentRow {
  id: string;
  name: string;
  course: string;
  attendance: number;
  fee: 'Paid' | 'Due soon' | 'Overdue';
  // Integer paise.
  amountDue: number;
}

const feeTones: Record<StudentRow['fee'], BadgeTone> = {
  Paid: 'success',
  'Due soon': 'warning',
  Overdue: 'danger',
};

const students: ReadonlyArray<StudentRow> = [
  {
    id: '1',
    name: 'Riya Sharma',
    course: 'CBSE-10-Mathematics',
    attendance: 96,
    fee: 'Paid',
    amountDue: 0,
  },
  {
    id: '2',
    name: 'Arjun Mehta',
    course: 'CBSE-12-Physics',
    attendance: 88,
    fee: 'Due soon',
    amountDue: 250000,
  },
  {
    id: '3',
    name: 'Neha Kapoor',
    course: 'ICSE-9-English',
    attendance: 74,
    fee: 'Overdue',
    amountDue: 180000,
  },
  {
    id: '4',
    name: 'Kabir Singh',
    course: 'CBSE-10-Science',
    attendance: 91,
    fee: 'Paid',
    amountDue: 0,
  },
];

const columns: ReadonlyArray<Column<StudentRow>> = [
  {
    id: 'name',
    header: 'Student',
    primary: true,
    cell: (row) => (
      <span className="flex items-center gap-3">
        <Avatar name={row.name} size="sm" />
        {row.name}
      </span>
    ),
  },
  { id: 'course', header: 'Course', cell: (row) => row.course },
  { id: 'attendance', header: 'Attendance', align: 'right', cell: (row) => `${row.attendance}%` },
  {
    id: 'fee',
    header: 'Fee status',
    cell: (row) => <Badge tone={feeTones[row.fee]}>{row.fee}</Badge>,
  },
  { id: 'due', header: 'Amount due', align: 'right', cell: (row) => formatInr(row.amountDue) },
];

type TableState = 'data' | 'loading' | 'empty' | 'error';

const tableStates: ReadonlyArray<SelectOption<TableState>> = [
  { value: 'data', label: 'With data' },
  { value: 'loading', label: 'Loading' },
  { value: 'empty', label: 'Empty' },
  { value: 'error', label: 'Error' },
];

const registerSteps = ['Student', 'Parent', 'Course', 'Review'];

export function NavigationAndData() {
  const [step, setStep] = useState(1);
  const [page, setPage] = useState(6);
  const [tableState, setTableState] = useState<TableState>('data');
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [tile, setTile] = useState<'due' | 'overdue' | null>(null);

  return (
    <>
      <Section
        id="navigation"
        title="Navigation"
        description="Tabs, steps and pages. The highlight glides between tabs, and the line between steps fills as you go."
      >
        <Example title="Tabs (arrow keys move between them)" className="block">
          <Tabs
            label="Student record"
            tabs={[
              {
                id: 'attendance',
                label: 'Attendance',
                icon: <CalendarCheck aria-hidden="true" className="size-4" strokeWidth={1.5} />,
                content: (
                  <p className="text-sm leading-6 text-ink-muted">
                    Present 23 of 24 days this month.
                  </p>
                ),
              },
              {
                id: 'material',
                label: 'Study material',
                icon: <BookOpen aria-hidden="true" className="size-4" strokeWidth={1.5} />,
                content: (
                  <p className="text-sm leading-6 text-ink-muted">12 items across 2 courses.</p>
                ),
              },
              {
                id: 'fees',
                label: 'Fees',
                icon: <Wallet aria-hidden="true" className="size-4" strokeWidth={1.5} />,
                content: (
                  <p className="text-sm leading-6 text-ink-muted">
                    No dues. Last payment verified on 2 December.
                  </p>
                ),
              },
            ]}
          />
        </Example>

        <Example title="Stepper" className="block">
          <Stepper steps={registerSteps} current={step} className="max-w-2xl" />
          {/* "compact" keeps the names out of the row, for narrow cards and many steps. */}
          <Stepper steps={registerSteps} current={step} compact className="mt-6 max-w-xs" />
          <div className="mt-5 flex gap-3">
            <Button
              variant="secondary"
              size="sm"
              disabled={step === 0}
              onClick={() => setStep((value) => Math.max(0, value - 1))}
            >
              Back
            </Button>
            <Button
              size="sm"
              disabled={step === registerSteps.length - 1}
              onClick={() => setStep((value) => Math.min(registerSteps.length - 1, value + 1))}
            >
              Next step
            </Button>
          </div>
        </Example>

        <Example title="Pagination" className="block">
          <Pagination page={page} limit={20} total={236} onPageChange={setPage} />
        </Example>
      </Section>

      <Section
        id="table"
        title="Data table"
        description="A table from 768 px up, with a sticky header and row hover. On phones each row becomes a card. Use the menu to see each state. Tick a row and the bulk bar slides up with what can be done to all the chosen rows."
      >
        <Example
          title="Stat tiles (the two in the middle filter a list when pressed; the last is a link)"
          className="block"
        >
          <div className="grid grid-cols-2 gap-3 xl:grid-cols-5">
            <StatTile
              label="Collected"
              icon={CircleCheck}
              value={formatInrWhole(4250000)}
              detail="17 fees"
            />
            <StatTile label="Loading" icon={Wallet} value={undefined} />
            <StatTile
              label="To pay"
              icon={Wallet}
              value={formatInrWhole(430000)}
              detail="2 fees"
              pressed={tile === 'due'}
              onClick={() => setTile(tile === 'due' ? null : 'due')}
            />
            <StatTile
              label="Overdue"
              icon={AlarmClock}
              value={formatInrWhole(180000)}
              detail="1 fee"
              pressed={tile === 'overdue'}
              onClick={() => setTile(tile === 'overdue' ? null : 'overdue')}
            />
            <StatTile
              label="Payments to verify"
              icon={Wallet}
              value="2"
              detail="Opens the list"
              to="/styleguide"
              className="col-span-2 xl:col-span-1"
            />
          </div>
        </Example>
        <Select
          label="Table state"
          value={tableState}
          onChange={setTableState}
          options={tableStates}
          className="max-w-xs"
        />
        <DataTable
          caption="Students"
          columns={columns}
          rows={tableState === 'empty' ? [] : students}
          getRowId={(row) => row.id}
          isLoading={tableState === 'loading'}
          error={tableState === 'error' ? 'The server took too long to answer.' : null}
          onRetry={() => setTableState('data')}
          selection={{
            selected: chosen,
            onChange: setChosen,
            // A row with nothing to pay cannot be reminded, so it has no checkbox.
            canSelect: (row) => row.amountDue > 0,
            label: (row) => `Choose ${row.name}`,
          }}
          empty={{
            title: 'No students yet',
            description: 'Approved registrations will appear here.',
            icon: UserPlus,
            action: <Button size="sm">Add a student</Button>,
          }}
        />
        <BulkBar count={chosen.size} noun="student" onClear={() => setChosen(new Set())}>
          <Button
            size="sm"
            onClick={() => setChosen(new Set())}
            leftIcon={<BellRing aria-hidden="true" className="size-4" strokeWidth={1.5} />}
          >
            Remind unpaid
          </Button>
        </BulkBar>
      </Section>
    </>
  );
}
