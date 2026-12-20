import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetAuthStoreForTests } from '../../features/auth/auth-store.ts';
import { mockApi, type ApiMock } from '../../test/api-mock.ts';
import { makeBranch, renderRoutes } from '../../test/render.tsx';
import { RegisterPage } from './register-page.tsx';

// Walking through the wizard takes longer than the usual five seconds for a test.
vi.setConfig({ testTimeout: 30_000 });

let api: ApiMock;
type User = ReturnType<typeof userEvent.setup>;

const sector17 = makeBranch({ name: 'Sector 17' });
const phase7 = makeBranch({ id: '64b000000000000000000002', name: 'Phase 7', city: 'Mohali' });
const usernameCheck = (name: string) => `GET /registrations/username-available?username=${name}`;

beforeEach(() => {
  api = mockApi();
  api.on('GET /branches?limit=100', { data: [sector17, phase7] });
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetAuthStoreForTests();
});

function openRegister(address = '/register'): User {
  renderRoutes([{ path: '/register', element: <RegisterPage /> }], address);
  // No pause between keystrokes: the wizard has a lot of typing.
  return userEvent.setup({ delay: null });
}

async function choose(user: User, label: RegExp, option: string) {
  await user.click(screen.getByRole('combobox', { name: label }));
  await user.click(await screen.findByRole('option', { name: option }));
}

const next = (user: User) => user.click(screen.getByRole('button', { name: 'Next' }));

async function fillStudent(user: User) {
  await user.type(screen.getByLabelText('Student’s full name'), 'Meera Sharma');
  await choose(user, /Day/, '21');
  await choose(user, /Month/, 'Feb');
  await choose(user, /Year/, '2012');
  await user.type(screen.getByLabelText('School'), 'St. Anne’s Convent School');
  await user.click(screen.getByRole('button', { name: 'CBSE' }));
  await choose(user, /Class/, 'Class 8');
}

async function fillParent(user: User, email = 'Anita@Example.com') {
  await user.type(await screen.findByLabelText('Parent’s or guardian’s name'), 'Anita Sharma');
  await user.type(screen.getByLabelText('Mobile number'), '98765 43210');
  if (email) await user.type(screen.getByLabelText('Email'), email);
}

async function fillAddress(user: User, branch: string | null = 'Sector 17, Chandigarh') {
  await user.type(await screen.findByLabelText('House or flat, and street'), '12 Model Town');
  await user.type(screen.getByLabelText('Area or sector'), 'Sector 17');
  await user.type(screen.getByLabelText('City'), 'Chandigarh');
  await user.type(screen.getByLabelText('State'), 'Chandigarh');
  await user.type(screen.getByLabelText('PIN code'), '160017');
  if (branch) await choose(user, /Branch/, branch);
}

// Steps one to three, ending on "Username and password".
async function reachLoginStep(user: User) {
  await fillStudent(user);
  await next(user);
  await fillParent(user);
  await next(user);
  await fillAddress(user);
  await next(user);
  await screen.findByRole('heading', { name: 'Username and password' });
}

describe('the register wizard', () => {
  it('checks each step, keeps the answers, and sends the registration', async () => {
    api.on(usernameCheck('meera.s'), { data: { available: true } });
    api.on('POST /registrations', { status: 201, data: { received: true } });
    // The link from a branch page carries that branch.
    const user = openRegister('/register?branch=sector-17-chandigarh');

    // An empty step does not move on, and says what is missing.
    await next(user);
    expect(await screen.findByText('Choose the date of birth.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'About the student' })).toBeInTheDocument();

    await fillStudent(user);
    // A fixed picker loses its message at once.
    expect(screen.queryByText('Choose the date of birth.')).not.toBeInTheDocument();
    await next(user);

    // The new step's heading takes the focus.
    const parentHeading = await screen.findByRole('heading', { name: 'Parent or guardian' });
    await waitFor(() => expect(parentHeading).toHaveFocus());

    // One email address is needed, the parent's or the student's.
    await fillParent(user, '');
    await next(user);
    expect(
      await screen.findByText(
        'Enter an email address here, or the student’s own on the first step.',
      ),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText('Email'), 'Anita@Example.com');
    await next(user);

    // The branch from the link is already chosen.
    await fillAddress(user, null);
    expect(screen.getByRole('combobox', { name: /Branch/ })).toHaveTextContent(
      'Sector 17, Chandigarh',
    );
    await next(user);

    // The username is checked a moment after the typing stops.
    await user.type(await screen.findByLabelText('Username'), 'Meera.S');
    expect(await screen.findByText('“meera.s” is free.')).toBeInTheDocument();
    expect(api.callsTo(usernameCheck('meera.s'))).toHaveLength(1);
    await user.type(screen.getByLabelText('Password'), 'a-good-password-1');
    expect(screen.getByText('Strong')).toBeInTheDocument();
    await next(user);
    expect(
      await screen.findByText('Tick the box to agree before you register.'),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('checkbox', { name: /I agree/ }));
    await next(user);

    // The review shows what was entered, and never the password.
    expect(await screen.findByRole('heading', { name: 'Check and send' })).toBeInTheDocument();
    expect(screen.getByText('21 Feb 2012')).toBeInTheDocument();
    expect(screen.getByText('Anita Sharma (Mother)')).toBeInTheDocument();
    expect(screen.queryByText('a-good-password-1')).not.toBeInTheDocument();

    // Going back to a step finds its answers still there.
    await user.click(screen.getByRole('button', { name: /Change.*The student/ }));
    expect(await screen.findByLabelText('Student’s full name')).toHaveValue('Meera Sharma');
    expect(screen.getByRole('combobox', { name: /Year/ })).toHaveTextContent('2012');
    for (const heading of [
      'Parent or guardian',
      'Address and branch',
      'Username and password',
      'Check and send',
    ]) {
      await next(user);
      await screen.findByRole('heading', { name: heading });
    }

    await user.click(screen.getByRole('button', { name: 'Send registration' }));

    expect(await screen.findByRole('heading', { name: 'Registration sent' })).toBeInTheDocument();
    expect(
      screen.getByText(/We'll let you know by email when you're approved/),
    ).toBeInTheDocument();
    expect(api.callsTo('POST /registrations')[0]?.body).toMatchObject({
      name: 'Meera Sharma',
      dateOfBirth: '2012-02-21',
      board: 'CBSE',
      classLevel: '8',
      parent: {
        name: 'Anita Sharma',
        relation: 'mother',
        // Tidied before it is sent: digits only, and the email in small letters.
        phone: '9876543210',
        email: 'anita@example.com',
      },
      address: { city: 'Chandigarh', pincode: '160017' },
      branchId: sector17.id,
      username: 'meera.s',
      password: 'a-good-password-1',
      consent: true,
    });
  });

  it('will not move on with a username that is taken', async () => {
    api.on(usernameCheck('meera.s'), { data: { available: false } });
    const user = openRegister();
    await reachLoginStep(user);

    await user.type(screen.getByLabelText('Username'), 'meera.s');
    expect(await screen.findByText('“meera.s” is already taken. Try another.')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Password'), 'a-good-password-1');
    await user.click(screen.getByRole('checkbox', { name: /I agree/ }));
    await next(user);

    expect(screen.getByRole('heading', { name: 'Username and password' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Check and send' })).not.toBeInTheDocument();
  });

  it('asks nothing while the username is not a valid one', async () => {
    const user = openRegister();
    await reachLoginStep(user);

    await user.type(screen.getByLabelText('Username'), 'no spaces');
    await user.tab();

    expect(
      await screen.findByText('Use letters, numbers, dots and underscores only, with no spaces.'),
    ).toBeInTheDocument();
    expect(api.calls.filter((call) => call.path.includes('username-available'))).toHaveLength(0);
  });

  it('goes back to the step the server complains about', async () => {
    // Free when checked, taken by the time the form is sent.
    api.on(usernameCheck('meera.s'), { data: { available: true } });
    api.on('POST /registrations', {
      status: 409,
      error: {
        code: 'USERNAME_TAKEN',
        message: 'That username is already taken. Choose another.',
        fields: { username: ['That username is already taken. Choose another.'] },
      },
    });
    const user = openRegister();
    await reachLoginStep(user);
    await user.type(screen.getByLabelText('Username'), 'meera.s');
    await screen.findByText('“meera.s” is free.');
    await user.type(screen.getByLabelText('Password'), 'a-good-password-1');
    await user.click(screen.getByRole('checkbox', { name: /I agree/ }));
    await next(user);
    await user.click(await screen.findByRole('button', { name: 'Send registration' }));

    expect(
      await screen.findByText('That username is already taken. Choose another.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Username and password' })).toBeInTheDocument();
    // What was typed is still there.
    expect(screen.getByLabelText('Username')).toHaveValue('meera.s');
  });

  it('shows the server’s refusal on the last step when it names no field', async () => {
    api.on(usernameCheck('meera.s'), { data: { available: true } });
    api.on('POST /registrations', {
      status: 429,
      error: { code: 'RATE_LIMITED', message: 'Please wait an hour, or call the branch.' },
    });
    const user = openRegister();
    await reachLoginStep(user);
    await user.type(screen.getByLabelText('Username'), 'meera.s');
    await user.type(screen.getByLabelText('Password'), 'a-good-password-1');
    await user.click(screen.getByRole('checkbox', { name: /I agree/ }));
    await next(user);
    await user.click(await screen.findByRole('button', { name: 'Send registration' }));

    expect(await screen.findByText('Please wait an hour, or call the branch.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Check and send' })).toBeInTheDocument();
  });
});
