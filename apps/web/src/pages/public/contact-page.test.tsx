import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockApi, type ApiMock } from '../../test/api-mock.ts';
import { makeBranch, renderRoutes } from '../../test/render.tsx';
import { ContactPage } from './contact-page.tsx';

// The real map needs WebGL, which the test browser does not have.
vi.mock('../../features/branches/map/lazy-map.tsx', () => ({
  LazyBranchMap: () => <div data-testid="map" />,
  LazyPinPickerMap: () => null,
}));

const sector17 = makeBranch({ id: '64b000000000000000000001', name: 'Sector 17' });
const phase7 = makeBranch({ id: '64b000000000000000000003', name: 'Phase 7', city: 'Mohali' });

let api: ApiMock;

beforeEach(() => {
  api = mockApi();
  api.on('GET /branches?limit=100', { data: [sector17, phase7] });
  api.on('GET /public/academy', {
    data: { academyName: 'The Study Shack', contact: { phone: null, email: null, address: '' } },
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function openContact(path = '/contact') {
  renderRoutes([{ path: '/contact', element: <ContactPage /> }], path);
  return userEvent.setup();
}

async function fillForm(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.type(await screen.findByLabelText('Your name'), 'Meera Sharma');
  await user.type(screen.getByLabelText('Phone'), '98765 43210');
  await user.type(screen.getByLabelText('Email'), 'meera@example.com');
  await user.type(screen.getByLabelText('Subject'), 'Seats for class 9');
  await user.type(screen.getByLabelText('Message'), 'Do you have seats for class 9 maths?');
}

describe('the Contact us form', () => {
  it('sends the message and says so', async () => {
    api.on('POST /contact', { status: 201, data: { received: true } });
    const user = openContact();
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Send message' }));

    expect(
      await screen.findByText('Thank you, Meera Sharma. Your message is with us.'),
    ).toBeInTheDocument();
    const [call] = api.callsTo('POST /contact');
    expect(call?.body).toMatchObject({
      name: 'Meera Sharma',
      // Spaces are stripped: phone numbers are stored as digits only.
      phone: '9876543210',
      email: 'meera@example.com',
      subject: 'Seats for class 9',
      message: 'Do you have seats for class 9 maths?',
    });
    // Sent without a login, and with no branch chosen.
    expect(call?.headers.Authorization).toBeUndefined();
    expect((call?.body as { branchId?: string }).branchId).toBeUndefined();
  });

  it('marks each missing field and sends nothing', async () => {
    const user = openContact();
    await user.click(await screen.findByRole('button', { name: 'Send message' }));

    expect(
      await screen.findByText('Enter a 10-digit mobile number, or a landline with its STD code.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Enter an email address, like name@example.com.')).toBeInTheDocument();
    expect(
      screen.getByText('Tell us a little more, in at least 10 characters.'),
    ).toBeInTheDocument();
    expect(api.callsTo('POST /contact')).toHaveLength(0);
  });

  it('chooses the branch named in the address', async () => {
    api.on('POST /contact', { status: 201, data: { received: true } });
    const user = openContact(`/contact?branch=${phase7.id}`);
    await fillForm(user);
    await waitFor(() => expect(screen.getByText('Phase 7, Mohali')).toBeInTheDocument());
    await user.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() => expect(api.callsTo('POST /contact')).toHaveLength(1));
    expect(api.callsTo('POST /contact')[0]?.body).toMatchObject({ branchId: phase7.id });
  });

  it('ignores a branch id that is not a real branch', async () => {
    api.on('POST /contact', { status: 201, data: { received: true } });
    const user = openContact('/contact?branch=64b0000000000000000000ff');
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Send message' }));

    await waitFor(() => expect(api.callsTo('POST /contact')).toHaveLength(1));
    expect(
      (api.callsTo('POST /contact')[0]?.body as { branchId?: string }).branchId,
    ).toBeUndefined();
  });

  it('keeps the honeypot field away from people', async () => {
    openContact();
    const trap = await screen.findByLabelText('Website', { selector: 'input' });
    // Out of the tab order and hidden from screen readers, so only programs fill it.
    expect(trap).toHaveAttribute('tabindex', '-1');
    expect(trap.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('shows the server’s reason when a message is refused', async () => {
    api.on('POST /contact', {
      status: 429,
      error: { code: 'RATE_LIMITED', message: 'Too many messages. Try again in an hour.' },
    });
    const user = openContact();
    await fillForm(user);
    await user.click(screen.getByRole('button', { name: 'Send message' }));

    expect(await screen.findByText('Too many messages. Try again in an hour.')).toBeInTheDocument();
    // What was typed is still there to send again.
    expect(screen.getByLabelText('Your name')).toHaveValue('Meera Sharma');
  });

  it('lists every branch with a way to call it', async () => {
    openContact();
    expect(await screen.findByRole('link', { name: 'Sector 17' })).toHaveAttribute(
      'href',
      '/centers/sector-17-chandigarh',
    );
    const calls = screen.getAllByRole('link', { name: '90000 00011' });
    expect(calls[0]).toHaveAttribute('href', 'tel:+919000000011');
  });
});
