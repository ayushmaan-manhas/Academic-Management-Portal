import { FolderOpen, GraduationCap, Search, UserRoundPlus, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { CLASS_LEVELS, SUGGESTED_BOARDS, type AdminStudentRow } from '@study-shack/shared';
import {
  Button,
  ButtonLink,
  ChoiceChips,
  DataTable,
  Input,
  Pagination,
  Select,
  type ChipOption,
  type Column,
  type SelectOption,
} from '../../../components/ui/index.ts';
import { Combobox, type ComboboxOption } from '../../../components/ui/combobox.tsx';
import { useBranchChoices } from '../../../features/courses/course-queries.ts';
import {
  STUDENT_PAGE_SIZE,
  useAdminStudents,
  useCourseChoices,
  type StudentSearch,
} from '../../../features/students/student-queries.ts';
import { StudentStatusBadge } from '../../../features/students/student-status.tsx';
import { ApiError } from '../../../lib/api-client.ts';
import { formatInr, formatNumber, formatPhone } from '../../../lib/format.ts';

type StatusFilter = 'active' | 'disabled' | 'all';

const STATUS_FILTERS: ReadonlyArray<ChipOption<StatusFilter>> = [
  { value: 'active', label: 'Active' },
  { value: 'disabled', label: 'Disabled' },
  { value: 'all', label: 'All' },
];

// A Select needs a value for "no filter"; '' means "nothing chosen yet" to it.
const EVERY = 'every';

const BOARD_OPTIONS: ReadonlyArray<SelectOption> = [
  { value: EVERY, label: 'Every board' },
  ...SUGGESTED_BOARDS.map((board) => ({ value: board, label: board })),
];
const CLASS_OPTIONS: ReadonlyArray<SelectOption> = [
  { value: EVERY, label: 'Every class' },
  ...CLASS_LEVELS.map((level) => ({ value: level, label: `Class ${level}` })),
];

const NO_FILTERS: StudentSearch = {
  q: '',
  status: '',
  branchId: '',
  courseId: '',
  board: '',
  classLevel: '',
  page: 1,
};

const columns: ReadonlyArray<Column<AdminStudentRow>> = [
  {
    id: 'student',
    header: 'Student',
    primary: true,
    cell: (row) => (
      <Link
        to={`/admin/students/${row.id}`}
        className="rounded-sm font-medium text-ink underline-offset-4 hover:underline"
      >
        {row.name}
        <span className="block text-sm font-normal text-ink-muted">
          {row.admissionNo ?? 'No admission number'} · {row.username}
        </span>
      </Link>
    ),
  },
  { id: 'class', header: 'Class', cell: (row) => `${row.board}, class ${row.classLevel}` },
  { id: 'branch', header: 'Branch', cell: (row) => row.branch.name },
  {
    id: 'parent',
    header: 'Parent',
    cell: (row) => (
      <>
        {row.parent.name}
        <span className="block text-sm text-ink-muted">{formatPhone(row.parent.phone)}</span>
      </>
    ),
  },
  {
    id: 'courses',
    header: 'Courses',
    align: 'right',
    cell: (row) => formatNumber(row.courseCount),
  },
  {
    id: 'fees',
    header: 'Each month',
    align: 'right',
    cell: (row) => <span className="tabular-nums">{formatInr(row.monthlyTotal)}</span>,
  },
  { id: 'status', header: 'Status', cell: (row) => <StudentStatusBadge status={row.status} /> },
  {
    id: 'actions',
    header: 'Actions',
    align: 'right',
    cell: (row) => (
      <ButtonLink
        to={`/admin/students/${row.id}`}
        variant="ghost"
        size="sm"
        leftIcon={<FolderOpen aria-hidden="true" className="size-4" strokeWidth={1.5} />}
      >
        Open
        <span className="sr-only">: {row.name}</span>
      </ButtonLink>
    ),
  },
];

// The admin's list of students, with search and filters. Registrations that are still
// waiting are not students yet; they are on the Registrations screen.
export function AdminStudentsPage() {
  const [text, setText] = useState('');
  // The dashboard's list of branches opens this list with "?branch=<id>". The address is
  // read once, as the list opens.
  const [params] = useSearchParams();
  const [search, setSearch] = useState<StudentSearch>(() => {
    const branch = params.get('branch') ?? '';
    return {
      ...NO_FILTERS,
      status: 'active',
      branchId: /^[0-9a-f]{24}$/.test(branch) ? branch : '',
    };
  });
  const students = useAdminStudents(search);
  const branches = useBranchChoices();
  const courses = useCourseChoices();
  const total = students.data?.meta.total ?? 0;

  const change = (changed: Partial<StudentSearch>): void =>
    setSearch((current) => ({ ...current, ...changed, page: 1 }));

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
  };

  const narrowed =
    search.q !== '' ||
    search.branchId !== '' ||
    search.courseId !== '' ||
    search.board !== '' ||
    search.classLevel !== '' ||
    search.status === 'disabled';

  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-title font-semibold text-ink">Students</h2>
          <p className="mt-1 max-w-2xl text-ink-muted">
            Everyone you have approved or added. Open a student to change their details, courses and
            fees, or to reset their password.
          </p>
        </div>
        <ButtonLink
          to="/admin/students/new"
          leftIcon={<UserRoundPlus aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Add a student
        </ButtonLink>
      </header>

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
            hint="A name, a username, an admission number or a parent’s mobile"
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
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Select
            label="Branch"
            value={search.branchId === '' ? EVERY : search.branchId}
            onChange={(value) => change({ branchId: value === EVERY ? '' : value })}
            options={branchOptions}
          />
          <Combobox
            label="Course"
            value={search.courseId}
            onChange={(courseId) => change({ courseId })}
            options={courseOptions}
            emptyText="No course matches"
            hint="Clear the box to show every course"
          />
          <Select
            label="Board"
            value={search.board === '' ? EVERY : search.board}
            onChange={(value) => change({ board: value === EVERY ? '' : value })}
            options={BOARD_OPTIONS}
          />
          <Select
            label="Class"
            value={search.classLevel === '' ? EVERY : search.classLevel}
            onChange={(value) => change({ classLevel: value === EVERY ? '' : value })}
            options={CLASS_OPTIONS}
          />
        </div>
      </div>

      <DataTable
        caption={search.q ? `Students matching “${search.q}”` : 'Students'}
        columns={columns}
        rows={students.data?.items}
        getRowId={(row) => row.id}
        isLoading={students.isPending}
        error={
          students.isError
            ? students.error instanceof ApiError
              ? students.error.message
              : 'The students could not load.'
            : null
        }
        onRetry={() => void students.refetch()}
        empty={
          narrowed
            ? {
                icon: Search,
                title: 'No student matches these choices',
                description: 'Change the search or the filters, or show every student.',
                action: (
                  <Button variant="secondary" onClick={showEverything}>
                    Show every student
                  </Button>
                ),
              }
            : {
                icon: GraduationCap,
                title: 'No students yet',
                description:
                  'Students appear here once you approve a registration, or add one yourself.',
                action: <ButtonLink to="/admin/students/new">Add a student</ButtonLink>,
              }
        }
      />

      {total > STUDENT_PAGE_SIZE ? (
        <Pagination
          page={search.page}
          limit={STUDENT_PAGE_SIZE}
          total={total}
          onPageChange={(page) => setSearch((current) => ({ ...current, page }))}
        />
      ) : null}
    </div>
  );
}
