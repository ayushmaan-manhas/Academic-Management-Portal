import { Building2, Eye, EyeOff, Pencil, Plus, Search, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import type { AdminBranch } from '@study-shack/shared';
import {
  Badge,
  Button,
  ButtonLink,
  DataTable,
  Input,
  Pagination,
  type Column,
} from '../../../components/ui/index.ts';
import {
  ADMIN_BRANCH_PAGE_SIZE,
  useAdminBranches,
} from '../../../features/branches/admin-branch-queries.ts';
import { ApiError } from '../../../lib/api-client.ts';
import { formatPhone } from '../../../lib/format.ts';

const columns: ReadonlyArray<Column<AdminBranch>> = [
  {
    id: 'name',
    header: 'Branch',
    primary: true,
    cell: (branch) => (
      <Link
        to={`/admin/branches/${branch.id}`}
        className="rounded-sm font-medium text-ink underline-offset-4 hover:underline"
      >
        {branch.name}
        <span className="block text-sm font-normal text-ink-muted">{branch.address.area}</span>
      </Link>
    ),
  },
  { id: 'city', header: 'City', cell: (branch) => branch.address.city },
  { id: 'phone', header: 'Phone', cell: (branch) => formatPhone(branch.phone) },
  {
    id: 'photos',
    header: 'Photos',
    align: 'right',
    cell: (branch) => branch.photos.length,
  },
  {
    id: 'status',
    header: 'On the website',
    // The icon and the word carry the meaning, not the colour alone.
    cell: (branch) =>
      branch.isActive ? (
        <Badge tone="success" icon={Eye}>
          Showing
        </Badge>
      ) : (
        <Badge tone="neutral" icon={EyeOff}>
          Hidden
        </Badge>
      ),
  },
  {
    id: 'actions',
    header: 'Actions',
    align: 'right',
    cell: (branch) => (
      <ButtonLink
        to={`/admin/branches/${branch.id}`}
        variant="ghost"
        size="sm"
        leftIcon={<Pencil aria-hidden="true" className="size-4" strokeWidth={1.5} />}
      >
        Edit
        <span className="sr-only">: {branch.name}</span>
      </ButtonLink>
    ),
  },
];

// The admin's list of branches, with search. Hidden branches are listed too.
export function AdminBranchesPage() {
  const [text, setText] = useState('');
  const [search, setSearch] = useState({ q: '', page: 1 });
  const branches = useAdminBranches(search);

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    setSearch({ q: text.trim(), page: 1 });
  };
  const clear = (): void => {
    setText('');
    setSearch({ q: '', page: 1 });
  };

  const total = branches.data?.meta.total ?? 0;

  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-title font-semibold text-ink">Branches</h2>
          <p className="mt-1 text-ink-muted">
            Each branch shows on the website&apos;s map, with its address, phone and photos.
          </p>
        </div>
        <ButtonLink
          to="/admin/branches/new"
          leftIcon={<Plus aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Add a branch
        </ButtonLink>
      </header>

      <form onSubmit={handleSubmit} noValidate className="flex max-w-xl items-start gap-2">
        <Input
          label="Search by name, area or city"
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
            onClick={clear}
          >
            <X aria-hidden="true" className="size-5" strokeWidth={1.5} />
          </Button>
        ) : null}
      </form>

      <DataTable
        caption={search.q ? `Branches matching “${search.q}”` : 'All branches'}
        columns={columns}
        rows={branches.data?.items}
        getRowId={(branch) => branch.id}
        isLoading={branches.isPending}
        error={
          branches.isError
            ? branches.error instanceof ApiError
              ? branches.error.message
              : 'The branches could not load.'
            : null
        }
        onRetry={() => void branches.refetch()}
        empty={
          search.q
            ? {
                icon: Search,
                title: `No branch matches “${search.q}”`,
                description: 'Check the spelling, or clear the search to see every branch.',
                action: (
                  <Button variant="secondary" onClick={clear}>
                    Clear the search
                  </Button>
                ),
              }
            : {
                icon: Building2,
                title: 'No branches yet',
                description:
                  'Add your first branch: name it, enter its address and drop a pin on the map.',
                action: <ButtonLink to="/admin/branches/new">Add a branch</ButtonLink>,
              }
        }
      />

      {total > ADMIN_BRANCH_PAGE_SIZE ? (
        <Pagination
          page={search.page}
          limit={ADMIN_BRANCH_PAGE_SIZE}
          total={total}
          onPageChange={(page) => setSearch((current) => ({ ...current, page }))}
        />
      ) : null}
    </div>
  );
}
