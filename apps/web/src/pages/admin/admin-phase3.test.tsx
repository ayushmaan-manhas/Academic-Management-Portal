import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PinPickerMapProps } from '../../features/branches/map/pin-picker-map.tsx';
import { mockApi, type ApiMock } from '../../test/api-mock.ts';
import { makeBranch, renderRoutes } from '../../test/render.tsx';
import { AdminBranchFormPage } from './branches/admin-branch-form-page.tsx';
import { AdminMessagesPage } from './messages/admin-messages-page.tsx';

// The real map needs WebGL. This stand-in has one button that "clicks the map" at a
// fixed point, which is all the form needs from it.
vi.mock('../../features/branches/map/lazy-map.tsx', () => ({
  LazyBranchMap: () => null,
  LazyPinPickerMap: ({ onChange }: PinPickerMapProps) => (
    <button type="button" onClick={() => onChange({ lat: 30.7333, lng: 76.7794 })}>
      Click the map
    </button>
  ),
}));

let api: ApiMock;

beforeEach(() => {
  api = mockApi();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const savedBranch = {
  ...makeBranch({ id: '64b0000000000000000000aa', name: 'Sector 22' }),
  isActive: true,
  createdAt: '2026-12-07T09:00:00.000Z',
  updatedAt: '2026-12-07T09:00:00.000Z',
};

function openNewBranch() {
  renderRoutes(
    [
      { path: '/admin/branches/new', element: <AdminBranchFormPage /> },
      { path: '/admin/branches/:id', element: <p>the saved branch page</p> },
    ],
    '/admin/branches/new',
  );
  return userEvent.setup();
}

async function fillBranch(user: ReturnType<typeof userEvent.setup>): Promise<void> {
  await user.type(screen.getByLabelText('Branch name'), 'Sector 22');
  await user.type(screen.getByLabelText('Building and street'), 'SCO 5, first floor');
  await user.type(screen.getByLabelText('Area or sector'), 'Sector 22');
  await user.type(screen.getByLabelText('City'), 'Chandigarh');
  await user.type(screen.getByLabelText('State'), 'Chandigarh');
  await user.type(screen.getByLabelText('PIN code'), '160022');
  await user.type(screen.getByLabelText('Phone'), '9000000017');
}

describe('adding a branch', () => {
  it('will not save a branch that has no pin', async () => {
    const user = openNewBranch();
    await fillBranch(user);
    await user.click(screen.getByRole('button', { name: 'Add branch' }));

    expect(
      await screen.findByText('Drop a pin on the map to show where the branch is.'),
    ).toBeInTheDocument();
    expect(api.callsTo('POST /admin/branches')).toHaveLength(0);
  });

  it('saves the pin as latitude and longitude under their own names', async () => {
    api.on('POST /admin/branches', { status: 201, data: savedBranch });
    const user = openNewBranch();
    await fillBranch(user);
    await user.click(screen.getByRole('button', { name: 'Click the map' }));
    expect(screen.getByText('30.733300')).toBeInTheDocument();
    expect(screen.getByText('76.779400')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Add branch' }));

    // After saving, the admin lands on the branch's own page, where photos are added.
    expect(await screen.findByText('the saved branch page')).toBeInTheDocument();
    expect(api.callsTo('POST /admin/branches')[0]?.body).toMatchObject({
      name: 'Sector 22',
      address: { area: 'Sector 22', city: 'Chandigarh', pincode: '160022' },
      location: { lat: 30.7333, lng: 76.7794 },
      phone: '9000000017',
      isActive: true,
    });
  });

  it('searches for the typed address only when asked, and places the pin on one match', async () => {
    api.on('GET /geocode?q=Sector%2022%2C%20Chandigarh%20160022', {
      data: [{ label: 'Sector 22, Chandigarh, India', lat: 30.7334, lng: 76.7713 }],
    });
    const user = openNewBranch();
    await fillBranch(user);
    expect(api.calls.some((call) => call.path.startsWith('/geocode'))).toBe(false);

    await user.click(screen.getByRole('button', { name: 'Use the address above' }));

    expect(await screen.findByText('30.733400')).toBeInTheDocument();
    expect(screen.getByLabelText('Search for the address')).toHaveValue(
      'Sector 22, Chandigarh 160022',
    );
  });

  it('puts the server’s complaint beside the field it is about', async () => {
    api.on('POST /admin/branches', {
      status: 400,
      error: {
        code: 'VALIDATION_FAILED',
        message: 'Some details need a look.',
        fields: { 'address.pincode': ['This PIN code is not in Chandigarh.'] },
      },
    });
    const user = openNewBranch();
    await fillBranch(user);
    await user.click(screen.getByRole('button', { name: 'Click the map' }));
    await user.click(screen.getByRole('button', { name: 'Add branch' }));

    expect(await screen.findByText('This PIN code is not in Chandigarh.')).toBeInTheDocument();
  });
});

describe('the Messages screen', () => {
  const message = {
    id: '64c000000000000000000001',
    name: 'Meera Sharma',
    phone: '9876543210',
    email: 'meera@example.com',
    branch: null,
    subject: 'Seats for class 9',
    message: 'Do you have seats for class 9 maths?',
    status: 'new',
    adminNote: '',
    replies: [],
    createdAt: '2026-12-07T09:52:00.000Z',
  };

  function openMessages() {
    api.on('GET /admin/contact-messages?page=1&limit=20', { data: [message] });
    renderRoutes([{ path: '/admin/messages', element: <AdminMessagesPage /> }], '/admin/messages');
    return userEvent.setup();
  }

  it('lists a message with its status in words and its time in India', async () => {
    openMessages();
    // The list is drawn twice, as a table for wide screens and as cards for phones.
    // The table is the one read here.
    const table = await screen.findByRole('table');
    const row = (await within(table).findByText('Meera Sharma')).closest('tr');
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByText('New')).toBeInTheDocument();
    // 09:52 UTC is 3:22 pm in India.
    expect(within(row as HTMLElement).getByText(/7 Dec 2026, 3:22\spm/)).toBeInTheDocument();
  });

  it('sends a reply and shows the message as replied', async () => {
    api.on(`POST /admin/contact-messages/${message.id}/reply`, ({ body }) => ({
      data: {
        ...message,
        status: 'replied',
        replies: [
          {
            body: (body as { body: string }).body,
            sentAt: '2026-12-07T10:00:00.000Z',
            sentByName: 'Teacher',
          },
        ],
      },
    }));
    const user = openMessages();
    const table = await screen.findByRole('table');
    await user.click(await within(table).findByRole('button', { name: /Open/ }));

    const drawer = await screen.findByRole('dialog');
    await user.type(
      within(drawer).getByLabelText('Reply by email'),
      'Yes, we have seats. Please visit this week.',
    );
    await user.click(within(drawer).getByRole('button', { name: 'Send reply' }));

    await waitFor(() => expect(within(drawer).getByText('Replied')).toBeInTheDocument());
    expect(within(drawer).getByText('Replies sent')).toBeInTheDocument();
    expect(api.callsTo(`POST /admin/contact-messages/${message.id}/reply`)[0]?.body).toEqual({
      body: 'Yes, we have seats. Please visit this week.',
    });
  });

  it('refuses a reply that is too short, without sending it', async () => {
    const user = openMessages();
    const table = await screen.findByRole('table');
    await user.click(await within(table).findByRole('button', { name: /Open/ }));
    const drawer = await screen.findByRole('dialog');
    await user.type(within(drawer).getByLabelText('Reply by email'), 'Yes');
    await user.click(within(drawer).getByRole('button', { name: 'Send reply' }));

    expect(
      await within(drawer).findByText('Write a reply of at least 10 characters.'),
    ).toBeInTheDocument();
    expect(api.calls.filter((call) => call.method === 'POST')).toHaveLength(0);
  });
});
