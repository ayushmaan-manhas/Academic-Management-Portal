import { RefreshCw, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../lib/cn.ts';
import { Button } from './button.tsx';
import { Checkbox } from './checkbox.tsx';
import { EmptyState } from './empty-state.tsx';
import { Skeleton, SkeletonGroup } from './skeleton.tsx';

export interface Column<T> {
  id: string;
  header: string;
  cell: (row: T) => ReactNode;
  align?: 'left' | 'right';
  // On phones this column becomes the title of each card. Mark one column.
  primary?: boolean;
}

// Lets rows be chosen with a checkbox, for an action on many rows at once (see BulkBar).
// The page owns the set of chosen ids.
export interface RowSelection<T> {
  selected: ReadonlySet<string>;
  onChange: (next: Set<string>) => void;
  // Rows that cannot be chosen get no checkbox. Left out, every row can be.
  canSelect?: (row: T) => boolean;
  // Names a row's checkbox for screen readers: "Choose Meera Sharma".
  label: (row: T) => string;
}

interface DataTableProps<T> {
  // What the table lists, for screen readers. For example "Students".
  caption: string;
  columns: ReadonlyArray<Column<T>>;
  rows: ReadonlyArray<T> | undefined;
  getRowId: (row: T) => string;
  isLoading?: boolean;
  // An error message to show instead of the rows.
  error?: string | null;
  onRetry?: () => void;
  empty?: {
    title: string;
    description?: string;
    icon?: LucideIcon;
    action?: ReactNode;
  };
  selection?: RowSelection<T>;
  className?: string;
}

// A designed table with every state built in: loading (skeleton rows), error (with
// Retry), empty, and data. From 768 px up it is a table with a sticky header and
// row hover. On phones each row becomes a card, because wide tables don't fit.
export function DataTable<T>({
  caption,
  columns,
  rows,
  getRowId,
  isLoading = false,
  error,
  onRetry,
  empty,
  selection,
  className,
}: DataTableProps<T>) {
  if (error) {
    return (
      <div className={cn('glass rounded-card', className)}>
        <EmptyState
          tone="danger"
          icon={TriangleAlert}
          title="Couldn't load this list"
          description={error}
          action={
            onRetry ? (
              <Button
                variant="secondary"
                onClick={onRetry}
                leftIcon={<RefreshCw aria-hidden="true" className="size-4" strokeWidth={1.5} />}
              >
                Try again
              </Button>
            ) : undefined
          }
        />
      </div>
    );
  }

  if (isLoading || rows === undefined) {
    return (
      <SkeletonGroup
        label={`Loading ${caption.toLowerCase()}`}
        className={cn('glass rounded-card p-4', className)}
      >
        <div className="grid gap-3">
          {Array.from({ length: 5 }, (_, row) => (
            <div key={row} className="flex items-center gap-4">
              <Skeleton className="size-10 shrink-0 rounded-full" />
              <div className="grid flex-1 gap-2">
                <Skeleton className="h-3.5 w-2/5" />
                <Skeleton className="h-3 w-3/5" />
              </div>
              <Skeleton className="hidden h-6 w-20 rounded-full sm:block" />
            </div>
          ))}
        </div>
      </SkeletonGroup>
    );
  }

  if (rows.length === 0) {
    return (
      <div className={cn('glass rounded-card', className)}>
        <EmptyState
          title={empty?.title ?? 'Nothing here yet'}
          {...(empty?.description ? { description: empty.description } : {})}
          {...(empty?.icon ? { icon: empty.icon } : {})}
          action={empty?.action}
        />
      </div>
    );
  }

  const primary = columns.find((column) => column.primary) ?? columns[0];
  const secondary = columns.filter((column) => column !== primary);

  // The rows of this page that can be chosen, and whether every one of them is.
  const selectable = selection
    ? rows.filter((row) => selection.canSelect?.(row) ?? true).map(getRowId)
    : [];
  const allChosen = selectable.length > 0 && selectable.every((id) => selection?.selected.has(id));
  const toggleAll = (): void => {
    if (!selection) return;
    const next = new Set(selection.selected);
    for (const id of selectable) {
      if (allChosen) next.delete(id);
      else next.add(id);
    }
    selection.onChange(next);
  };
  const toggle = (id: string): void => {
    if (!selection) return;
    const next = new Set(selection.selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    selection.onChange(next);
  };
  // The checkbox of one row, or nothing for a row that cannot be chosen.
  const rowCheckbox = (row: T) => {
    if (!selection || !(selection.canSelect?.(row) ?? true)) return null;
    const id = getRowId(row);
    return (
      <Checkbox
        label={<span className="sr-only">{selection.label(row)}</span>}
        checked={selection.selected.has(id)}
        onChange={() => toggle(id)}
      />
    );
  };

  return (
    // min-w-0: inside a grid or flex parent a wide table scrolls in its own box, where
    // it would otherwise push the page wider than the screen.
    <div className={cn('min-w-0', className)}>
      {/* 768 px and up: a real table. */}
      <div
        data-lenis-prevent
        className="glass hidden max-h-[32rem] overflow-auto rounded-card md:block"
      >
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
            <tr>
              {selection ? (
                <th
                  scope="col"
                  className="sticky top-0 z-10 w-12 border-b border-line bg-surface-raised py-3.5 pr-0 pl-5 text-left"
                >
                  <Checkbox
                    label={<span className="sr-only">Choose every row on this page</span>}
                    checked={allChosen}
                    disabled={selectable.length === 0}
                    onChange={toggleAll}
                  />
                </th>
              ) : null}
              {columns.map((column) => (
                <th
                  key={column.id}
                  scope="col"
                  className={cn(
                    'sticky top-0 z-10 border-b border-line bg-surface-raised px-5 py-3.5 text-xs font-medium tracking-wide whitespace-nowrap text-ink-muted uppercase',
                    column.align === 'right' ? 'text-right' : 'text-left',
                  )}
                >
                  {column.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={getRowId(row)}
                className={cn(
                  'border-b border-line transition-colors duration-150 last:border-b-0 hover:bg-brand/8',
                  selection?.selected.has(getRowId(row)) && 'bg-brand/8',
                )}
              >
                {selection ? <td className="py-3.5 pr-0 pl-5">{rowCheckbox(row)}</td> : null}
                {columns.map((column) => (
                  <td
                    key={column.id}
                    className={cn(
                      'px-5 py-3.5 text-ink',
                      column.align === 'right' && 'text-right tabular-nums',
                    )}
                  >
                    {column.cell(row)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phones: one card per row. */}
      <ul aria-label={caption} className="grid gap-3 md:hidden">
        {rows.map((row) => (
          <li key={getRowId(row)} className="glass rounded-card p-4">
            <div className="flex items-start justify-between gap-3">
              {primary ? (
                <div className="min-w-0 font-medium text-ink">{primary.cell(row)}</div>
              ) : null}
              {rowCheckbox(row)}
            </div>
            <dl className="mt-3 grid gap-2 text-sm">
              {secondary.map((column) => (
                <div key={column.id} className="flex items-center justify-between gap-4">
                  <dt className="text-ink-muted">{column.header}</dt>
                  <dd className="text-right text-ink">{column.cell(row)}</dd>
                </div>
              ))}
            </dl>
          </li>
        ))}
      </ul>
    </div>
  );
}
