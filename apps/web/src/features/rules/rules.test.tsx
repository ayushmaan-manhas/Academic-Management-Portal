import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MyRules, Rule, UserRole } from '@study-shack/shared';
import { Toaster } from '../../components/ui/index.ts';
import { AdminRulesPage } from '../../pages/admin/rules/admin-rules-page.tsx';
import { StudentRulesPage } from '../../pages/student/rules/student-rules-page.tsx';
import { makeSession, makeUser, mockApi, type ApiMock } from '../../test/api-mock.ts';
import { renderRoutes } from '../../test/render.tsx';
import { applySession, resetAuthStoreForTests } from '../auth/auth-store.ts';

let api: ApiMock;
const STAMP = '2026-12-01T03:30:00.000Z';
const ON_TIME = '64b0000000000000000000d1';
const HOMEWORK = '64b0000000000000000000d2';
const PHONES = '64b0000000000000000000d3';

const makeRule = (id: string, title: string, overrides: Partial<Rule> = {}): Rule => ({
  id,
  title,
  body: '',
  isActive: true,
  updatedAt: STAMP,
  ...overrides,
});

const threeRules = (): Rule[] => [
  makeRule(ON_TIME, 'Be on time for every class', { body: 'Class starts on the hour.' }),
  makeRule(HOMEWORK, 'Finish homework before the next class'),
  makeRule(PHONES, 'Phones stay in your bag', { isActive: false }),
];

function signInAs(role: UserRole): void {
  applySession(makeSession(makeUser({ role, name: role === 'admin' ? 'Asha Rao' : 'Meera' })));
}

// "Add a rule" is off until the list has loaded.
async function addButton(): Promise<HTMLElement> {
  await screen.findByRole('list', { name: 'Rules, in the order students see them' });
  return screen.getByRole('button', { name: 'Add a rule' });
}

// The rule titles in the order they are on screen.
function titlesOnScreen(): string[] {
  const list = screen.getByRole('list', { name: 'Rules, in the order students see them' });
  return within(list)
    .getAllByRole('heading', { level: 3 })
    .map((heading) => heading.textContent.replace(/^(Rule \d+|Hidden rule): /, ''));
}

beforeEach(() => {
  api = mockApi();
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetAuthStoreForTests();
});

// ---------- The teacher's list ----------

describe('the admin rules page', () => {
  // The pretend server keeps the list, so a refetch after a change gives the new state.
  function openRules(start: Rule[] = threeRules()) {
    let rules = start;
    signInAs('admin');
    api.on('GET /admin/rules', () => ({ data: rules }));
    renderRoutes(
      [
        {
          path: '/admin/rules',
          element: (
            <>
              <AdminRulesPage />
              <Toaster />
            </>
          ),
        },
      ],
      '/admin/rules',
    );
    return {
      set(next: Rule[]) {
        rules = next;
      },
      get: () => rules,
    };
  }

  it('lists the rules in order, numbered as students see them', async () => {
    openRules();

    expect(
      await screen.findByRole('heading', { name: 'Rule 1: Be on time for every class' }),
    ).toBeInTheDocument();
    expect(titlesOnScreen()).toEqual([
      'Be on time for every class',
      'Finish homework before the next class',
      'Phones stay in your bag',
    ]);
    // A hidden rule has no number and says so in words.
    expect(
      screen.getByRole('heading', { name: 'Hidden rule: Phones stay in your bag' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Hidden from students')).toBeInTheDocument();
    expect(screen.getByText('3 rules, 2 shown to students.')).toBeInTheDocument();
    // The ends of the list cannot move further.
    expect(
      screen.getByRole('button', { name: 'Move up: Be on time for every class' }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Move down: Phones stay in your bag' }),
    ).toBeDisabled();
  });

  it('saves the whole new order in one request', async () => {
    const user = userEvent.setup();
    const server = openRules();
    api.on('PUT /admin/rules/order', ({ body }) => {
      const { ids } = body as { ids: string[] };
      const next = ids.flatMap((id) => server.get().find((rule) => rule.id === id) ?? []);
      server.set(next);
      return { data: next };
    });

    await user.click(
      await screen.findByRole('button', { name: 'Move down: Be on time for every class' }),
    );

    await waitFor(() => expect(api.callsTo('PUT /admin/rules/order')).toHaveLength(1));
    expect(api.callsTo('PUT /admin/rules/order')[0]?.body).toEqual({
      ids: [HOMEWORK, ON_TIME, PHONES],
    });
    await waitFor(() =>
      expect(titlesOnScreen()).toEqual([
        'Finish homework before the next class',
        'Be on time for every class',
        'Phones stay in your bag',
      ]),
    );
    expect(
      screen.getByText('“Be on time for every class” is now at place 2 of 3.'),
    ).toBeInTheDocument();
    // The focus stays on the button that was pressed, so it can be pressed again.
    await waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Move down: Be on time for every class' }),
      ).toHaveFocus(),
    );
  });

  it('puts the list back when the new order is refused', async () => {
    const user = userEvent.setup();
    openRules();
    api.on('PUT /admin/rules/order', {
      status: 409,
      error: { code: 'RULES_CHANGED', message: 'The list has changed. It was loaded again.' },
    });

    await user.click(
      await screen.findByRole('button', { name: 'Move up: Phones stay in your bag' }),
    );

    expect(await screen.findByText('The new order was not saved')).toBeInTheDocument();
    expect(screen.getByText('The list has changed. It was loaded again.')).toBeInTheDocument();
    await waitFor(() =>
      expect(titlesOnScreen()).toEqual([
        'Be on time for every class',
        'Finish homework before the next class',
        'Phones stay in your bag',
      ]),
    );
  });

  it('hides a rule from students with its switch', async () => {
    const user = userEvent.setup();
    const server = openRules();
    api.on(`PATCH /admin/rules/${HOMEWORK}`, ({ body }) => {
      const next = server
        .get()
        .map((rule) => (rule.id === HOMEWORK ? { ...rule, ...(body as Partial<Rule>) } : rule));
      server.set(next);
      return { data: { rule: next[1], notified: 0 } };
    });

    const toggle = await screen.findByRole('switch', {
      name: 'Shown to students: Finish homework before the next class',
    });
    expect(toggle).toBeChecked();
    await user.click(toggle);

    await waitFor(() => expect(api.callsTo(`PATCH /admin/rules/${HOMEWORK}`)).toHaveLength(1));
    expect(api.callsTo(`PATCH /admin/rules/${HOMEWORK}`)[0]?.body).toEqual({ isActive: false });
    expect(
      await screen.findByRole('heading', {
        name: 'Hidden rule: Finish homework before the next class',
      }),
    ).toBeInTheDocument();
    expect(await screen.findByText('3 rules, 1 shown to students.')).toBeInTheDocument();
  });

  it('adds a rule and tells the students when asked', async () => {
    const user = userEvent.setup({ delay: null });
    const server = openRules();
    const NEW_ID = '64b0000000000000000000d9';
    api.on('POST /admin/rules', ({ body }) => {
      const input = body as { title: string; body: string; isActive: boolean };
      const rule = makeRule(NEW_ID, input.title, { body: input.body, isActive: input.isActive });
      server.set([...server.get(), rule]);
      return { status: 201, data: { rule, notified: 2 } };
    });

    await user.click(await addButton());
    const dialog = await screen.findByRole('dialog', { name: 'Add a rule' });
    await user.type(within(dialog).getByLabelText('The rule'), 'Bring your notebook');
    await user.type(
      within(dialog).getByLabelText('More about it (optional)'),
      'One notebook for each subject.',
    );
    await user.click(
      within(dialog).getByRole('switch', {
        name: /Tell every student that the rules have changed/,
      }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Add the rule' }));

    await waitFor(() => expect(api.callsTo('POST /admin/rules')).toHaveLength(1));
    expect(api.callsTo('POST /admin/rules')[0]?.body).toEqual({
      title: 'Bring your notebook',
      body: 'One notebook for each subject.',
      isActive: true,
      notify: true,
    });
    expect(await screen.findByText('Rule added')).toBeInTheDocument();
    expect(
      screen.getByText('2 students were told that the rules have changed.'),
    ).toBeInTheDocument();
    await waitFor(() => expect(titlesOnScreen()).toContain('Bring your notebook'));
  });

  it('does not tell students about a rule that is hidden', async () => {
    const user = userEvent.setup({ delay: null });
    openRules();
    api.on('POST /admin/rules', ({ body }) => ({
      status: 201,
      data: {
        rule: makeRule('64b0000000000000000000d8', (body as { title: string }).title, {
          isActive: false,
        }),
        notified: 0,
      },
    }));

    await user.click(await addButton());
    const dialog = await screen.findByRole('dialog', { name: 'Add a rule' });
    const tell = within(dialog).getByRole('switch', {
      name: /Tell every student that the rules have changed/,
    });
    await user.click(tell);
    expect(tell).toBeChecked();

    await user.click(within(dialog).getByRole('switch', { name: /Show this rule to students/ }));
    expect(tell).not.toBeChecked();
    expect(tell).toBeDisabled();

    await user.type(within(dialog).getByLabelText('The rule'), 'A rule still being written');
    await user.click(within(dialog).getByRole('button', { name: 'Add the rule' }));

    await waitFor(() => expect(api.callsTo('POST /admin/rules')).toHaveLength(1));
    expect(api.callsTo('POST /admin/rules')[0]?.body).toMatchObject({
      isActive: false,
      notify: false,
    });
    expect(await screen.findByText('It is hidden from students.')).toBeInTheDocument();
  });

  it('asks for the rule before saving', async () => {
    const user = userEvent.setup({ delay: null });
    openRules();

    await user.click(await addButton());
    const dialog = await screen.findByRole('dialog', { name: 'Add a rule' });
    await user.click(within(dialog).getByRole('button', { name: 'Add the rule' }));

    expect(await within(dialog).findByText('Use at least 3 characters.')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('The rule')).toBeInvalid();
    expect(api.callsTo('POST /admin/rules')).toHaveLength(0);
  });

  it('edits a rule', async () => {
    const user = userEvent.setup({ delay: null });
    const server = openRules();
    api.on(`PATCH /admin/rules/${ON_TIME}`, ({ body }) => {
      const next = server
        .get()
        .map((rule) => (rule.id === ON_TIME ? { ...rule, ...(body as Partial<Rule>) } : rule));
      server.set(next);
      return { data: { rule: next[0], notified: 0 } };
    });

    await user.click(
      await screen.findByRole('button', { name: 'Edit: Be on time for every class' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Edit the rule' });
    const title = within(dialog).getByLabelText('The rule');
    expect(title).toHaveValue('Be on time for every class');
    await user.clear(title);
    await user.type(title, 'Reach five minutes early');
    await user.click(within(dialog).getByRole('button', { name: 'Save the rule' }));

    await waitFor(() => expect(api.callsTo(`PATCH /admin/rules/${ON_TIME}`)).toHaveLength(1));
    expect(api.callsTo(`PATCH /admin/rules/${ON_TIME}`)[0]?.body).toEqual({
      title: 'Reach five minutes early',
      body: 'Class starts on the hour.',
      isActive: true,
      notify: false,
    });
    expect(await screen.findByText('Rule saved')).toBeInTheDocument();
    await waitFor(() => expect(titlesOnScreen()[0]).toBe('Reach five minutes early'));
  });

  it('deletes a rule after asking', async () => {
    const user = userEvent.setup();
    const server = openRules();
    api.on(`DELETE /admin/rules/${PHONES}`, () => {
      server.set(server.get().filter((rule) => rule.id !== PHONES));
      return { data: { deleted: true } };
    });

    await user.click(
      await screen.findByRole('button', { name: 'Delete: Phones stay in your bag' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Delete this rule?' });
    expect(
      within(dialog).getByText(/“Phones stay in your bag” will be removed for good/),
    ).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Delete for good' }));

    await waitFor(() => expect(api.callsTo(`DELETE /admin/rules/${PHONES}`)).toHaveLength(1));
    expect(await screen.findByText('Rule deleted')).toBeInTheDocument();
    await waitFor(() =>
      expect(titlesOnScreen()).toEqual([
        'Be on time for every class',
        'Finish homework before the next class',
      ]),
    );
  });

  it('offers the first rule when there are none', async () => {
    openRules([]);

    expect(await screen.findByRole('heading', { name: 'No rules yet' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add the first rule' })).toBeInTheDocument();
  });

  it('says so when the rules cannot load', async () => {
    signInAs('admin');
    api.on('GET /admin/rules', {
      status: 500,
      error: { code: 'INTERNAL', message: 'Something went wrong on our side.' },
    });
    renderRoutes([{ path: '/admin/rules', element: <AdminRulesPage /> }], '/admin/rules');

    expect(
      await screen.findByRole('heading', { name: 'The rules could not load' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add a rule' })).toBeDisabled();
  });
});

// ---------- The student's page ----------

describe('the student rules page', () => {
  function openMine(reply: MyRules | 'error') {
    signInAs('student');
    api.on(
      'GET /me/rules',
      reply === 'error'
        ? { status: 500, error: { code: 'INTERNAL', message: 'Something went wrong.' } }
        : { data: reply },
    );
    renderRoutes([{ path: '/student/rules', element: <StudentRulesPage /> }], '/student/rules');
  }

  it('shows the rules in the order the server gives them', async () => {
    openMine({
      items: [
        { id: HOMEWORK, title: 'Finish homework before the next class', body: '' },
        {
          id: ON_TIME,
          title: 'Be on time for every class',
          body: 'Class starts on the hour. See https://example.com/timetable.',
        },
      ],
      updatedAt: '2026-12-04T06:00:00.000Z',
    });

    expect(
      await screen.findByRole('heading', { name: 'Rule 1: Finish homework before the next class' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: 'Rule 2: Be on time for every class' }),
    ).toBeInTheDocument();
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Finish homework before the next class');
    expect(items[1]).toHaveTextContent('Be on time for every class');
    expect(screen.getByText('Last updated 4 Dec 2026')).toBeInTheDocument();
    // A web address the teacher typed can be opened.
    expect(screen.getByRole('link', { name: /example\.com\/timetable/ })).toHaveAttribute(
      'href',
      'https://example.com/timetable',
    );
  });

  it('says so when no rules have been posted', async () => {
    openMine({ items: [], updatedAt: null });

    expect(
      await screen.findByRole('heading', { name: 'No rules have been posted yet' }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Last updated/)).not.toBeInTheDocument();
  });

  it('offers to try again when the rules cannot load', async () => {
    openMine('error');

    expect(
      await screen.findByRole('heading', { name: 'The rules could not load' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
  });
});
