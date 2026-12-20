import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { getPageItems, Pagination } from './pagination.tsx';

describe('getPageItems', () => {
  it('shows every page when there are few', () => {
    expect(getPageItems(1, 1)).toEqual([1]);
    expect(getPageItems(2, 5)).toEqual([1, 2, 3, 4, 5]);
    expect(getPageItems(1, 0)).toEqual([]);
  });

  it('skips pages on both sides of the current page', () => {
    expect(getPageItems(6, 12)).toEqual([1, 'gap-before', 5, 6, 7, 'gap-after', 12]);
  });

  it('skips pages on one side only near the ends', () => {
    expect(getPageItems(1, 12)).toEqual([1, 2, 'gap-after', 12]);
    expect(getPageItems(12, 12)).toEqual([1, 'gap-before', 11, 12]);
  });

  it('shows a single skipped page instead of a gap', () => {
    expect(getPageItems(4, 12)).toEqual([1, 2, 3, 4, 5, 'gap-after', 12]);
    expect(getPageItems(9, 12)).toEqual([1, 'gap-before', 8, 9, 10, 11, 12]);
  });
});

describe('Pagination', () => {
  it('says which rows are showing and marks the current page', () => {
    render(<Pagination page={6} limit={20} total={236} onPageChange={() => undefined} />);

    expect(screen.getByText(/Showing/)).toHaveTextContent('Showing 101 to 120 of 236');
    expect(screen.getByRole('button', { name: 'Page 6' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Page 5' })).not.toHaveAttribute('aria-current');
  });

  it('asks for the next and previous page', async () => {
    const onPageChange = vi.fn();
    render(<Pagination page={6} limit={20} total={236} onPageChange={onPageChange} />);

    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await userEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    expect(onPageChange.mock.calls).toEqual([[7], [5]]);
  });

  it('disables Previous on the first page and Next on the last', () => {
    const { rerender } = render(
      <Pagination page={1} limit={20} total={236} onPageChange={() => undefined} />,
    );
    expect(screen.getByRole('button', { name: 'Previous page' })).toBeDisabled();

    rerender(<Pagination page={12} limit={20} total={236} onPageChange={() => undefined} />);
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();
  });
});
