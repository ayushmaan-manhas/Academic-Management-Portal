import { ChevronLeft, ChevronRight, Ellipsis } from 'lucide-react';
import { cn } from '../../lib/cn.ts';

export type PageItem = number | 'gap-before' | 'gap-after';

// Works out which page buttons to show: always the first and last page, the current
// page with `siblings` pages on each side, and a gap marker where pages are skipped.
// For example, page 6 of 12 gives: 1, gap, 5, 6, 7, gap, 12.
export function getPageItems(page: number, totalPages: number, siblings = 1): PageItem[] {
  if (totalPages <= 1) return totalPages === 1 ? [1] : [];

  const first = 1;
  const last = totalPages;
  const start = Math.max(first + 1, page - siblings);
  const end = Math.min(last - 1, page + siblings);

  const items: PageItem[] = [first];
  // A gap of exactly one page is shown as that page; an ellipsis would save nothing.
  if (start > first + 2) items.push('gap-before');
  else if (start === first + 2) items.push(first + 1);
  for (let current = start; current <= end; current += 1) items.push(current);
  if (end < last - 2) items.push('gap-after');
  else if (end === last - 2) items.push(last - 1);
  items.push(last);
  return items;
}

interface PaginationProps {
  // The current page, counting from 1.
  page: number;
  // Rows per page.
  limit: number;
  // Rows in total, from the API's meta.total.
  total: number;
  onPageChange: (page: number) => void;
  className?: string;
}

const control =
  'grid h-10 min-w-10 place-items-center rounded-xl px-2 text-sm tabular-nums transition-colors duration-150 ' +
  'disabled:cursor-not-allowed disabled:opacity-40';

// Page controls for a list. It matches the API's paging: ?page=&limit= and meta.total.
export function Pagination({ page, limit, total, onPageChange, className }: PaginationProps) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const from = total === 0 ? 0 : (page - 1) * limit + 1;
  const to = Math.min(page * limit, total);

  return (
    <nav
      aria-label="Pagination"
      className={cn('flex flex-wrap items-center justify-between gap-3', className)}
    >
      <p className="text-sm text-ink-muted tabular-nums">
        Showing <span className="text-ink">{from}</span> to <span className="text-ink">{to}</span>{' '}
        of <span className="text-ink">{total}</span>
      </p>

      <ul className="flex items-center gap-1">
        <li>
          <button
            type="button"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className={cn(control, 'text-ink hover:bg-brand/12')}
          >
            <ChevronLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />
          </button>
        </li>

        {/* Phones get a compact "Page 2 of 7"; wider screens get the numbered buttons. */}
        <li className="px-2 text-sm text-ink-muted tabular-nums sm:hidden">
          Page <span className="text-ink">{page}</span> of {totalPages}
        </li>
        {getPageItems(page, totalPages).map((item) =>
          typeof item === 'number' ? (
            <li key={item} className="hidden sm:block">
              <button
                type="button"
                aria-label={`Page ${item}`}
                aria-current={item === page ? 'page' : undefined}
                onClick={() => onPageChange(item)}
                className={cn(
                  control,
                  item === page
                    ? 'border border-brand/45 bg-brand/15 font-semibold text-ink'
                    : 'text-ink-muted hover:bg-brand/12 hover:text-ink',
                )}
              >
                {item}
              </button>
            </li>
          ) : (
            <li
              key={item}
              aria-hidden="true"
              className="hidden h-10 w-8 place-items-center text-ink-muted sm:grid"
            >
              <Ellipsis className="size-4" strokeWidth={1.5} />
            </li>
          ),
        )}

        <li>
          <button
            type="button"
            aria-label="Next page"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className={cn(control, 'text-ink hover:bg-brand/12')}
          >
            <ChevronRight aria-hidden="true" className="size-4" strokeWidth={1.5} />
          </button>
        </li>
      </ul>
    </nav>
  );
}
