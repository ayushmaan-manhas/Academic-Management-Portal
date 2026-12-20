import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { Select, type SelectOption } from './select.tsx';

const options: ReadonlyArray<SelectOption> = [
  { value: 'cbse', label: 'CBSE' },
  { value: 'icse', label: 'ICSE', disabled: true },
  { value: 'state', label: 'State Board' },
];

function BoardSelect() {
  const [value, setValue] = useState('');
  return <Select label="Board" value={value} onChange={setValue} options={options} />;
}

describe('Select', () => {
  it('is named by its label and starts closed', () => {
    render(<BoardSelect />);
    const trigger = screen.getByRole('combobox', { name: 'Board' });

    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
  });

  it('opens with the keyboard, skips disabled options, and chooses with Enter', async () => {
    const user = userEvent.setup();
    render(<BoardSelect />);
    const trigger = screen.getByRole('combobox');

    await user.tab();
    expect(trigger).toHaveFocus();
    await user.keyboard('{ArrowDown}');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('option')).toHaveLength(3);

    // ICSE is disabled, so one press of the arrow goes from CBSE to State Board.
    await user.keyboard('{ArrowDown}{Enter}');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveTextContent('State Board');
    expect(trigger).toHaveFocus();
  });

  it('closes on Escape without changing the value', async () => {
    const user = userEvent.setup();
    render(<BoardSelect />);
    const trigger = screen.getByRole('combobox');

    await user.click(trigger);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    await user.keyboard('{Escape}');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveTextContent('');
  });

  it('chooses an option by typing its first letters', async () => {
    const user = userEvent.setup();
    render(<BoardSelect />);

    await user.tab();
    await user.keyboard('st');
    expect(screen.getByRole('combobox')).toHaveTextContent('State Board');
  });

  it('will not choose a disabled option when it is clicked', async () => {
    const user = userEvent.setup();
    render(<BoardSelect />);
    const trigger = screen.getByRole('combobox');

    await user.click(trigger);
    await user.click(screen.getByRole('option', { name: 'ICSE' }));
    expect(trigger).toHaveTextContent('');
  });

  it('shows an error with the field marked invalid', () => {
    render(
      <Select
        label="Board"
        value=""
        onChange={() => undefined}
        options={options}
        error="Choose a board."
      />,
    );
    const trigger = screen.getByRole('combobox');

    expect(trigger).toHaveAttribute('aria-invalid', 'true');
    expect(trigger).toHaveAccessibleDescription('Choose a board.');
  });
});
