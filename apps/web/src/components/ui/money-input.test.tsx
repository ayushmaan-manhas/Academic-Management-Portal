import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { MoneyInput } from './money-input.tsx';

// The field with the form's side of it: the amount in paise, shown beside the field.
function FeeField({ start = null }: { start?: number | null }) {
  const [paise, setPaise] = useState<number | null>(start);
  return (
    <>
      <MoneyInput label="Monthly fee" value={paise} onChange={setPaise} />
      <output aria-label="paise">{paise === null ? 'nothing' : String(paise)}</output>
      <button type="button" onClick={() => setPaise(250000)}>
        Set to 2,500
      </button>
    </>
  );
}

const field = () => screen.getByLabelText('Monthly fee (₹)');
const paise = () => screen.getByLabelText('paise');

describe('MoneyInput', () => {
  it('says in its label that the amount is in rupees', () => {
    render(<FeeField />);

    expect(field()).toHaveValue('');
    expect(field()).toHaveAttribute('inputmode', 'decimal');
  });

  it('takes rupees as typed, and hands the form paise', async () => {
    const user = userEvent.setup();
    render(<FeeField />);

    await user.type(field(), '1500.5');
    expect(paise()).toHaveTextContent('150050');
    // While typing, the text is left alone; on leaving, it is tidied.
    expect(field()).toHaveValue('1500.5');
    await user.tab();
    expect(field()).toHaveValue('1,500.50');
  });

  it('groups a large amount the Indian way on leaving the field', async () => {
    const user = userEvent.setup();
    render(<FeeField />);

    await user.type(field(), '150000');
    await user.tab();

    expect(field()).toHaveValue('1,50,000');
    expect(paise()).toHaveTextContent('15000000');
  });

  it('shows the amount it is given, and follows a change from the form', async () => {
    const user = userEvent.setup();
    render(<FeeField start={150000} />);

    expect(field()).toHaveValue('1,500');
    await user.click(screen.getByRole('button', { name: 'Set to 2,500' }));
    expect(field()).toHaveValue('2,500');
  });

  it('gives the form nothing, and says why, for text that is not an amount', async () => {
    const user = userEvent.setup();
    render(<FeeField start={150000} />);

    await user.clear(field());
    expect(paise()).toHaveTextContent('nothing');
    await user.type(field(), '15 hundred');

    expect(paise()).toHaveTextContent('nothing');
    expect(screen.getByText('Enter an amount, such as 1500 or 1500.50.')).toBeInTheDocument();
    expect(field()).toBeInvalid();
    // What was typed stays, so it can be corrected.
    await user.tab();
    expect(field()).toHaveValue('15 hundred');
  });
});
