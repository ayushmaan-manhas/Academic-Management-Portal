import { BookOpen, FolderOpen, Plus, Search, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { AdminCourse, CourseStatus } from '@study-shack/shared';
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
import {
  ADMIN_COURSE_PAGE_SIZE,
  useAdminCourses,
  useBranchChoices,
  type AdminCourseSearch,
} from '../../../features/courses/course-queries.ts';
import { CourseStatusBadge } from '../../../features/courses/course-status.tsx';
import { ApiError } from '../../../lib/api-client.ts';
import { formatNumber } from '../../../lib/format.ts';

type StatusFilter = CourseStatus | 'all';

const STATUS_FILTERS: ReadonlyArray<ChipOption<StatusFilter>> = [
  { value: 'active', label: 'Active' },
  { value: 'archived', label: 'Archived' },
  { value: 'all', label: 'All' },
];

const EVERY_BRANCH = 'every';

function taughtAt(course: AdminCourse): string {
  if (course.branches.length === 0) return 'No branch yet';
  if (course.branches.length <= 2) return course.branches.map((branch) => branch.name).join(', ');
  return `${course.branches[0]?.name ?? ''} and ${course.branches.length - 1} more`;
}

const columns: ReadonlyArray<Column<AdminCourse>> = [
  {
    id: 'name',
    header: 'Course',
    primary: true,
    cell: (course) => (
      <Link
        to={`/admin/courses/${course.id}`}
        className="rounded-sm font-medium text-ink underline-offset-4 hover:underline"
      >
        {course.name}
        <span className="block text-sm font-normal text-ink-muted">
          {course.board}, class {course.classLevel}
        </span>
      </Link>
    ),
  },
  { id: 'subject', header: 'Subject', cell: (course) => course.subject },
  { id: 'branches', header: 'Taught at', cell: taughtAt },
  {
    id: 'materials',
    header: 'Study material',
    align: 'right',
    cell: (course) => formatNumber(course.materialCount),
  },
  {
    id: 'status',
    header: 'Status',
    cell: (course) => <CourseStatusBadge status={course.status} />,
  },
  {
    id: 'actions',
    header: 'Actions',
    align: 'right',
    cell: (course) => (
      <ButtonLink
        to={`/admin/courses/${course.id}`}
        variant="ghost"
        size="sm"
        leftIcon={<FolderOpen aria-hidden="true" className="size-4" strokeWidth={1.5} />}
      >
        Open
        <span className="sr-only">: {course.name}</span>
      </ButtonLink>
    ),
  },
];

// The admin's list of courses, with search and filters by status and branch.
export function AdminCoursesPage() {
  const [text, setText] = useState('');
  const [search, setSearch] = useState<AdminCourseSearch>({
    q: '',
    status: 'active',
    branchId: '',
    page: 1,
  });
  const courses = useAdminCourses(search);
  const branches = useBranchChoices();
  const total = courses.data?.meta.total ?? 0;

  const branchOptions: SelectOption[] = [
    { value: EVERY_BRANCH, label: 'Every branch' },
    ...(branches.data ?? []).map((branch) => ({
      value: branch.id,
      label: `${branch.name}, ${branch.address.city}`,
    })),
  ];

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setSearch((current) => ({ ...current, q: text.trim(), page: 1 }));
  };
  const clearSearch = (): void => {
    setText('');
    setSearch((current) => ({ ...current, q: '', page: 1 }));
  };
  const showEverything = (): void => {
    setText('');
    setSearch({ q: '', status: '', branchId: '', page: 1 });
  };

  // With a search, a branch or "Archived" chosen, an empty list means "nothing matches".
  // Otherwise there is simply nothing to show yet, and the next step is to add a course.
  const narrowed = search.q !== '' || search.branchId !== '' || search.status === 'archived';

  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-title font-semibold text-ink">Courses</h2>
          <p className="mt-1 max-w-2xl text-ink-muted">
            A course is a board, a class and a subject, such as CBSE-10-Mathematics. Open one to
            post its study material.
          </p>
        </div>
        <ButtonLink
          to="/admin/courses/new"
          leftIcon={<Plus aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Add a course
        </ButtonLink>
      </header>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_18rem] lg:items-end">
        <div className="grid gap-4">
          <ChoiceChips
            label="Show"
            options={STATUS_FILTERS}
            value={search.status === '' ? 'all' : search.status}
            onChange={(status) =>
              setSearch((current) => ({
                ...current,
                status: status === 'all' ? '' : status,
                page: 1,
              }))
            }
          />
          <form onSubmit={handleSubmit} noValidate className="flex max-w-xl items-start gap-2">
            <Input
              label="Search by name"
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
                onClick={clearSearch}
              >
                <X aria-hidden="true" className="size-5" strokeWidth={1.5} />
              </Button>
            ) : null}
          </form>
        </div>
        <Select
          label="Taught at"
          value={search.branchId === '' ? EVERY_BRANCH : search.branchId}
          onChange={(value) =>
            setSearch((current) => ({
              ...current,
              branchId: value === EVERY_BRANCH ? '' : value,
              page: 1,
            }))
          }
          options={branchOptions}
        />
      </div>

      <DataTable
        caption={search.q ? `Courses matching “${search.q}”` : 'Courses'}
        columns={columns}
        rows={courses.data?.items}
        getRowId={(course) => course.id}
        isLoading={courses.isPending}
        error={
          courses.isError
            ? courses.error instanceof ApiError
              ? courses.error.message
              : 'The courses could not load.'
            : null
        }
        onRetry={() => void courses.refetch()}
        empty={
          narrowed
            ? {
                icon: Search,
                title: 'No course matches these choices',
                description: 'Change the search or the filters, or show every course.',
                action: (
                  <Button variant="secondary" onClick={showEverything}>
                    Show every course
                  </Button>
                ),
              }
            : {
                icon: BookOpen,
                title: search.status === 'active' ? 'No active courses' : 'No courses yet',
                description:
                  search.status === 'active'
                    ? 'Add a course: choose its board and class, and name the subject. Courses you have archived are under “Archived”.'
                    : 'Add your first course: choose its board and class, and name the subject.',
                action: <ButtonLink to="/admin/courses/new">Add a course</ButtonLink>,
              }
        }
      />

      {total > ADMIN_COURSE_PAGE_SIZE ? (
        <Pagination
          page={search.page}
          limit={ADMIN_COURSE_PAGE_SIZE}
          total={total}
          onPageChange={(page) => setSearch((current) => ({ ...current, page }))}
        />
      ) : null}
    </div>
  );
}
