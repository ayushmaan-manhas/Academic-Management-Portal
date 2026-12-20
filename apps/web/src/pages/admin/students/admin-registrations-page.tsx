import { ClipboardCheck, ClipboardList, ClipboardX } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import type { AdminStudentRow } from '@study-shack/shared';
import {
  ButtonLink,
  ChoiceChips,
  DataTable,
  Pagination,
  type ChipOption,
  type Column,
} from '../../../components/ui/index.ts';
import {
  STUDENT_PAGE_SIZE,
  useRegistrations,
  type RegistrationStatus,
} from '../../../features/students/student-queries.ts';
import { ApiError } from '../../../lib/api-client.ts';
import { formatDateTime } from '../../../lib/dates.ts';
import { formatPhone, telHref } from '../../../lib/format.ts';

const FILTERS: ReadonlyArray<ChipOption<RegistrationStatus>> = [
  { value: 'pending', label: 'Waiting' },
  { value: 'rejected', label: 'Rejected' },
];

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
        <span className="block text-sm font-normal text-ink-muted">Username: {row.username}</span>
      </Link>
    ),
  },
  { id: 'class', header: 'Class', cell: (row) => `${row.board}, class ${row.classLevel}` },
  { id: 'branch', header: 'Branch', cell: (row) => `${row.branch.name}, ${row.branch.city}` },
  {
    id: 'parent',
    header: 'Parent',
    cell: (row) => (
      <>
        {row.parent.name}
        <a
          href={telHref(row.parent.phone)}
          className="block rounded-sm text-sm text-ink-muted underline-offset-4 hover:text-ink hover:underline"
        >
          {formatPhone(row.parent.phone)}
        </a>
      </>
    ),
  },
  { id: 'registered', header: 'Registered', cell: (row) => formatDateTime(row.registeredAt) },
  {
    id: 'actions',
    header: 'Actions',
    align: 'right',
    cell: (row) => (
      <ButtonLink
        to={`/admin/students/${row.id}`}
        variant="secondary"
        size="sm"
        leftIcon={<ClipboardCheck aria-hidden="true" className="size-4" strokeWidth={1.5} />}
      >
        Review
        <span className="sr-only">: {row.name}</span>
      </ButtonLink>
    ),
  },
];

// The queue of registrations from the website: the ones waiting for an answer, oldest
// first, and the ones that were rejected.
export function AdminRegistrationsPage() {
  const [status, setStatus] = useState<RegistrationStatus>('pending');
  const [page, setPage] = useState(1);
  const registrations = useRegistrations(status, page);
  const total = registrations.data?.meta.total ?? 0;

  return (
    <div className="grid gap-6">
      <header>
        <h2 className="font-display text-title font-semibold text-ink">Registrations</h2>
        <p className="mt-1 max-w-2xl text-ink-muted">
          Families who registered on the website. Nobody can sign in until you approve them. Open
          one to read it, then approve it with its courses, or reject it with a reason.
        </p>
      </header>

      <ChoiceChips
        label="Show"
        options={FILTERS}
        value={status}
        onChange={(next) => {
          setStatus(next);
          setPage(1);
        }}
      />

      <DataTable
        caption={status === 'pending' ? 'Registrations waiting' : 'Rejected registrations'}
        columns={columns}
        rows={registrations.data?.items}
        getRowId={(row) => row.id}
        isLoading={registrations.isPending}
        error={
          registrations.isError
            ? registrations.error instanceof ApiError
              ? registrations.error.message
              : 'The registrations could not load.'
            : null
        }
        onRetry={() => void registrations.refetch()}
        empty={
          status === 'pending'
            ? {
                icon: ClipboardList,
                title: 'Nobody is waiting',
                description:
                  'New registrations from the website show here, and you get an email for each one.',
              }
            : {
                icon: ClipboardX,
                title: 'No rejected registrations',
                description: 'A registration you reject stays here, and can still be approved.',
              }
        }
      />

      {total > STUDENT_PAGE_SIZE ? (
        <Pagination page={page} limit={STUDENT_PAGE_SIZE} total={total} onPageChange={setPage} />
      ) : null}
    </div>
  );
}
