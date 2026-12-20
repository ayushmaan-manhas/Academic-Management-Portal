import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { DateOfBirthField } from './date-of-birth-field.tsx';

function Field({ start = '' }: { start?: string }) {
  const [value, setValue] = useState(start);
  return (
    <>
      <DateOfBirthField value={value} onChange={setValue} />
      <output aria-label="value">{value === '' ? 'nothing' : value}</output>
    </>
  );
}

type User = ReturnType<typeof userEvent.setup>;

async function choose(user: User, label: RegExp, option: string) {
  await user.click(screen.getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

async function daysOffered(user: User): Promise<number> {
  // The list of the picker used before may still be closing; wait until it has gone.
  await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument());
  await user.click(screen.getByRole('combobox', { name: /Day/ }));
  const count = within(await screen.findByRole('listbox')).getAllByRole('option').length;
  await user.keyboard('{Escape}');
  return count;
}

describe('DateOfBirthField', () => {
  it('gives the form a date only once the day, month and year are all chosen', async () => {
    const user = userEvent.setup();
    render(<Field />);

    await choose(user, /Day/, '5');
    await choose(user, /Month/, 'Jul');
    expect(screen.getByLabelText('value')).toHaveTextContent('nothing');
    await choose(user, /Year/, '2011');

    expect(screen.getByLabelText('value')).toHaveTextContent('2011-07-05');
  });

  it('shows the date it is given', () => {
    render(<Field start="2012-02-21" />);

    expect(screen.getByRole('combobox', { name: /Day/ })).toHaveTextContent('21');
    expect(screen.getByRole('combobox', { name: /Month/ })).toHaveTextContent('Feb');
    expect(screen.getByRole('combobox', { name: /Year/ })).toHaveTextContent('2012');
  });

  it('offers only the days the month has', async () => {
    const user = userEvent.setup();
    render(<Field />);

    expect(await daysOffered(user)).toBe(31);
    await choose(user, /Month/, 'Apr');
    expect(await daysOffered(user)).toBe(30);
    // February: 29 days in a leap year, 28 otherwise.
    await choose(user, /Month/, 'Feb');
    await choose(user, /Year/, '2012');
    expect(await daysOffered(user)).toBe(29);
    await choose(user, /Year/, '2011');
    expect(await daysOffered(user)).toBe(28);
  });
});
