import { ArrowRight, Download, Trash2 } from 'lucide-react';
import { useState } from 'react';
import {
  Accordion,
  Button,
  ButtonLink,
  Checkbox,
  ChoiceChips,
  DatePicker,
  Input,
  MoneyInput,
  PasswordInput,
  Select,
  Switch,
  Textarea,
  type ChipOption,
  type SelectOption,
} from '../../components/ui/index.ts';
import { Combobox, type ComboboxOption } from '../../components/ui/combobox.tsx';
import { PasswordStrength } from '../../components/ui/password-strength.tsx';
import { todayInIst } from '../../lib/dates.ts';
import { Example, Section } from './section.tsx';

type Board = 'cbse' | 'icse' | 'state';

const boards: ReadonlyArray<SelectOption<Board>> = [
  { value: 'cbse', label: 'CBSE' },
  { value: 'icse', label: 'ICSE' },
  { value: 'state', label: 'State Board' },
];

const courses: ReadonlyArray<ComboboxOption> = [
  { value: 'cbse-10-maths', label: 'CBSE-10-Mathematics', keywords: ['maths'] },
  { value: 'cbse-10-science', label: 'CBSE-10-Science' },
  { value: 'cbse-12-physics', label: 'CBSE-12-Physics' },
  { value: 'cbse-12-chemistry', label: 'CBSE-12-Chemistry' },
  { value: 'icse-9-english', label: 'ICSE-9-English' },
  { value: 'icse-9-maths', label: 'ICSE-9-Mathematics', keywords: ['maths'] },
  { value: 'state-8-science', label: 'State-8-Science' },
];

type Radius = '5' | '10' | '20' | '30';

const radii: ReadonlyArray<ChipOption<Radius>> = [
  { value: '5', label: '5 km' },
  { value: '10', label: '10 km' },
  { value: '20', label: '20 km' },
  { value: '30', label: '30 km' },
];

const questions = [
  {
    id: 'parents',
    title: 'Do parents get their own login?',
    content: (
      <p className="leading-7 text-ink-muted">
        Parents use their child's student login. Emails go to the parent's address as well.
      </p>
    ),
  },
  {
    id: 'fees',
    title: 'How are fees paid?',
    content: (
      <p className="leading-7 text-ink-muted">
        By UPI. Pay from any UPI app, then enter the transaction ID in the portal.
      </p>
    ),
  },
  {
    id: 'app',
    title: 'Is there a mobile app?',
    content: <p className="leading-7 text-ink-muted">An app is on the way.</p>,
  },
];

export function Controls() {
  const [radius, setRadius] = useState<Radius>('10');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [board, setBoard] = useState<Board | ''>('');
  const [course, setCourse] = useState('');
  const [date, setDate] = useState('');
  const [fee, setFee] = useState<number | null>(150000);
  const [agreed, setAgreed] = useState(false);
  const [emails, setEmails] = useState(true);

  const fakeSave = (): void => {
    setSaving(true);
    window.setTimeout(() => setSaving(false), 1600);
  };

  return (
    <>
      <Section
        id="buttons"
        title="Buttons"
        description="Buttons spring when pressed and glow on hover and focus. Leaf lime is the one main action on a screen."
      >
        <Example title="Variants">
          <Button>Primary</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="ghost">Ghost</Button>
          <Button
            variant="danger"
            leftIcon={<Trash2 aria-hidden="true" className="size-4" strokeWidth={1.5} />}
          >
            Delete
          </Button>
        </Example>
        <Example title="Sizes">
          <Button size="sm">Small</Button>
          <Button size="md">Medium</Button>
          <Button size="lg">Large</Button>
        </Example>
        <Example title="States and options">
          <Button loading={saving} onClick={fakeSave}>
            {saving ? 'Saving' : 'Click to load'}
          </Button>
          <Button disabled>Disabled</Button>
          <Button
            variant="secondary"
            leftIcon={<Download aria-hidden="true" className="size-4" strokeWidth={1.5} />}
          >
            With icon
          </Button>
          <Button magnetic>Magnetic</Button>
          <ButtonLink
            to="/styleguide/portal"
            variant="secondary"
            rightIcon={<ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.5} />}
          >
            Link styled as a button
          </ButtonLink>
        </Example>
      </Section>

      <Section
        id="forms"
        title="Form controls"
        description="Every field has a floating label and a focus glow. None of them is a browser default."
      >
        <div className="grid gap-5 md:grid-cols-2">
          <Input
            label="Student name"
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
            autoComplete="off"
          />
          <Input
            label="Parent's email"
            type="email"
            defaultValue="parent@example.com"
            hint="Fee reminders are also sent here."
          />
          <Input
            label="Username"
            defaultValue="riya 2026"
            error="Use letters, numbers and underscores only, with no spaces."
          />
          <Input label="Roll number" defaultValue="TSS-0042" disabled />
          <div className="grid content-start gap-3">
            <PasswordInput
              label="New password"
              value={password}
              onChange={(event) => setPassword(event.currentTarget.value)}
              autoComplete="new-password"
              hint="The eye shows what you typed. Caps Lock gets a warning."
            />
            <PasswordStrength password={password} />
          </div>
          <Select
            label="Board"
            value={board}
            onChange={setBoard}
            options={boards}
            hint="Arrow keys, Enter and typing all work."
          />
          <Combobox
            label="Course"
            value={course}
            onChange={setCourse}
            options={courses}
            hint="Type to filter, e.g. “maths”."
          />
          <DatePicker
            label="Start date"
            value={date}
            onChange={setDate}
            min={todayInIst()}
            hint="Past dates can't be picked in this example."
          />
          <MoneyInput
            label="Monthly fee"
            value={fee}
            onChange={setFee}
            hint={
              fee === null
                ? 'Type rupees; the form gets paise.'
                : `The form gets ${fee} paise. Leave the field to tidy the number.`
            }
          />
          <Select
            label="Class"
            value=""
            onChange={() => undefined}
            options={[]}
            error="Choose a board first."
          />
          <div className="grid max-w-56 grid-cols-2 gap-2">
            {/* Dense: less padding at the sides, for selects that share a narrow row. */}
            <Select dense label="Board" value={board} onChange={setBoard} options={boards} />
            <Select
              dense
              label="Medium"
              value="en"
              onChange={() => undefined}
              options={[{ value: 'en', label: 'English' }]}
            />
          </div>
        </div>
        <Example title="Checkbox and switch" className="items-start gap-8">
          <Checkbox
            label="I agree to the rules and regulations"
            description="You can read them before you register."
            checked={agreed}
            onChange={(event) => setAgreed(event.currentTarget.checked)}
          />
          <Checkbox label="Disabled, ticked" checked disabled readOnly />
          <Switch
            label="Email me fee reminders"
            checked={emails}
            onChange={(event) => setEmails(event.currentTarget.checked)}
          />
          <Switch label="Disabled" disabled />
        </Example>
        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <Textarea
            label="Message"
            rows={4}
            value={message}
            onChange={(event) => setMessage(event.currentTarget.value)}
            hint={`${message.length} of 2000 characters`}
          />
          <Textarea
            label="Reply"
            rows={4}
            defaultValue="Yes"
            error="Write a reply of at least 10 characters."
          />
        </div>
        <Example title="Choice chips: pick one of a few" className="items-start">
          <ChoiceChips
            label="Search radius"
            showLabel
            options={radii}
            value={radius}
            onChange={setRadius}
          />
        </Example>
      </Section>

      <Section
        id="accordion"
        title="Accordion"
        description="Questions that open one at a time, for FAQs. Each heading is a real button, so it works with the keyboard and screen readers."
      >
        <Accordion items={questions} defaultOpenId="parents" className="max-w-2xl" />
      </Section>
    </>
  );
}
