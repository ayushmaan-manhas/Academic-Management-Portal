import { CalendarOff, CircleHelp, RefreshCw, WifiOff } from 'lucide-react';
import { useState } from 'react';
import type { InboxItem } from '@study-shack/shared';
import {
  Avatar,
  Badge,
  Button,
  Card,
  Dialog,
  Drawer,
  EmptyState,
  Notice,
  Skeleton,
  SkeletonGroup,
  toast,
  Tooltip,
} from '../../components/ui/index.ts';
import { CopyButton } from '../../components/ui/copy-button.tsx';
import { Timeline, type TimelineStep } from '../../components/ui/timeline.tsx';
import { NotificationCard } from '../../features/notifications/notification-card.tsx';
import { ReadProgress } from '../../features/notifications/read-progress.tsx';
import { Example, Section } from './section.tsx';

// Made-up notifications for the examples below.
const SAMPLE_TIME = new Date(Date.now() - 12 * 60_000).toISOString();
const SAMPLE_NOTIFICATIONS: InboxItem[] = [
  {
    id: 'sample-1',
    notificationId: 'sample-a',
    kind: 'announcement',
    event: null,
    title: 'Holiday on Friday',
    body: 'The academy is closed on Friday for Gurpurab.\nClasses are back on Saturday at the usual time.',
    images: [],
    link: 'https://example.com/calendar',
    createdAt: SAMPLE_TIME,
    readAt: null,
  },
  {
    id: 'sample-2',
    notificationId: 'sample-b',
    kind: 'system',
    event: 'appointment.confirmed',
    title: 'Appointment confirmed',
    body: 'Your meeting on 12 Dec 2026, 4:30 pm at Sector 17 is confirmed.',
    images: [],
    link: '/styleguide/portal',
    createdAt: SAMPLE_TIME,
    readAt: null,
  },
  {
    id: 'sample-3',
    notificationId: 'sample-c',
    kind: 'system',
    event: 'material.created',
    title: 'New study material: Trigonometry notes',
    body: 'Trigonometry notes was added to CBSE-10-Mathematics.',
    images: [],
    link: null,
    createdAt: '2026-12-01T10:30:00.000Z',
    readAt: '2026-12-01T12:00:00.000Z',
  },
];

// The three stages a fee payment goes through, for the timeline example.
const PAYMENT_STAGES: ReadonlyArray<ReadonlyArray<TimelineStep>> = [
  [
    { id: 'sent', title: 'Fee reminder sent', detail: '1 Dec 2026, 9:00 am', state: 'done' },
    {
      id: 'submitted',
      title: 'Payment submitted',
      detail: 'Pay by UPI, then enter the transaction ID.',
      state: 'current',
    },
    { id: 'verified', title: 'Verified by the teacher', state: 'upcoming' },
  ],
  [
    { id: 'sent', title: 'Fee reminder sent', detail: '1 Dec 2026, 9:00 am', state: 'done' },
    { id: 'submitted', title: 'Payment submitted', detail: '4 Dec 2026, 6:12 pm', state: 'done' },
    {
      id: 'verified',
      title: 'Verified by the teacher',
      detail: 'The teacher is checking it against the bank.',
      state: 'current',
    },
  ],
  [
    { id: 'sent', title: 'Fee reminder sent', detail: '1 Dec 2026, 9:00 am', state: 'done' },
    { id: 'submitted', title: 'Payment submitted', detail: '4 Dec 2026, 6:12 pm', state: 'done' },
    {
      id: 'verified',
      title: 'Verified by the teacher',
      detail: '5 Dec 2026, 10:30 am · receipt SSR-2026-0001',
      state: 'done',
    },
  ],
  [
    { id: 'sent', title: 'Fee reminder sent', detail: '1 Dec 2026, 9:00 am', state: 'done' },
    {
      id: 'submitted',
      title: 'Payment not accepted',
      detail: 'The transaction ID does not match any payment.',
      state: 'problem',
    },
    { id: 'verified', title: 'Verified by the teacher', state: 'upcoming' },
  ],
];

type Overlay = 'dialog' | 'drawer' | 'sheet' | null;

export function Feedback() {
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [stage, setStage] = useState(0);
  const close = (): void => setOverlay(null);

  return (
    <>
      <Section
        id="feedback"
        title="Feedback"
        description="Status always comes with an icon or words, never colour alone."
      >
        <Example title="Badges">
          <Badge>Draft</Badge>
          <Badge tone="brand">CBSE-10</Badge>
          <Badge tone="success">Paid</Badge>
          <Badge tone="warning">Due soon</Badge>
          <Badge tone="danger">Overdue</Badge>
          <Badge tone="info">Submitted</Badge>
        </Example>
        <Example title="Toasts">
          <Button variant="secondary" onClick={() => toast.success('Payment verified')}>
            Success
          </Button>
          <Button
            variant="secondary"
            onClick={() =>
              toast.error("Couldn't save", { description: 'Check your connection and try again.' })
            }
          >
            Error
          </Button>
          <Button variant="secondary" onClick={() => toast.warning('Fees are due in 3 days')}>
            Warning
          </Button>
          <Button
            variant="secondary"
            onClick={() => toast.info('New study material in CBSE-10-Science')}
          >
            Info
          </Button>
        </Example>
        <div className="grid items-start gap-4 md:grid-cols-2">
          <Notice tone="info" title="Waiting for approval">
            The academy has not approved this registration yet.
          </Notice>
          <Notice tone="success" title="Password changed">
            Other devices have been signed out.
          </Notice>
          <Notice tone="warning" title="Account locked for a short while">
            Too many wrong passwords. Try again in 15 minutes.
          </Notice>
          <Notice
            tone="danger"
            title="Wrong username or password"
            action={
              <Button size="sm" variant="secondary">
                Reset your password
              </Button>
            }
          >
            A notice stays in the page, next to what it is about. A toast is for a passing message.
          </Notice>
        </div>
        <Example title="Tooltip (hover or focus) and avatars">
          <Tooltip label="Explains a control. Press Escape to hide.">
            <button
              type="button"
              aria-label="Help"
              className="grid size-10 place-items-center rounded-full text-ink-muted transition-colors duration-150 hover:bg-brand/12 hover:text-ink"
            >
              <CircleHelp aria-hidden="true" className="size-5" strokeWidth={1.5} />
            </button>
          </Tooltip>
          <Avatar name="Riya Sharma" size="sm" />
          <Avatar name="Arjun Mehta" />
          <Avatar name="Neha" size="lg" />
        </Example>
        <Example title="Copy button (the tick pops in, and the words change)">
          <CopyButton value="studyshack@okhdfcbank" label="Copy UPI ID" />
          <CopyButton value="412345678901" label="Copy" variant="ghost" size="sm" />
        </Example>
        <Example title="Timeline (press the button to move it on)" className="block">
          <div className="grid max-w-md gap-5">
            <Timeline label="Progress of a payment" steps={PAYMENT_STAGES[stage] ?? []} />
            <div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => setStage((current) => (current + 1) % PAYMENT_STAGES.length)}
              >
                Next stage
              </Button>
            </div>
          </div>
        </Example>
      </Section>

      <Section
        id="states"
        title="Loading, empty and error"
        description="Every list and page gets all three. Each one says what is happening and offers a next step."
      >
        <div className="grid gap-5 lg:grid-cols-3">
          <Card>
            <SkeletonGroup label="Loading example" className="grid gap-4">
              <div className="flex items-center gap-3">
                <Skeleton className="size-12 rounded-full" />
                <div className="grid flex-1 gap-2">
                  <Skeleton className="h-4 w-3/5" />
                  <Skeleton className="h-3 w-2/5" />
                </div>
              </div>
              <Skeleton className="h-24 w-full rounded-control" />
              <Skeleton className="h-4 w-4/5" />
            </SkeletonGroup>
          </Card>
          <Card padded={false}>
            <EmptyState
              icon={CalendarOff}
              title="No appointments yet"
              description="When you book a visit with the teacher, it will show up here."
              action={<Button size="sm">Book an appointment</Button>}
            />
          </Card>
          <Card padded={false}>
            <EmptyState
              tone="danger"
              icon={WifiOff}
              title="Couldn't load your fees"
              description="The connection dropped. Your data is safe."
              action={
                <Button
                  size="sm"
                  variant="secondary"
                  leftIcon={<RefreshCw aria-hidden="true" className="size-4" strokeWidth={1.5} />}
                >
                  Try again
                </Button>
              }
            />
          </Card>
        </div>
      </Section>

      <Section
        id="notifications"
        title="Notifications"
        description="An unread notification carries the word “New” and a tinted card. The read progress says its numbers in words; the bar only repeats them."
      >
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <ul className="grid gap-3">
            {SAMPLE_NOTIFICATIONS.map((item) => (
              <li key={item.id}>
                <NotificationCard item={item} onMarkRead={() => toast.info('Marked as read')} />
              </li>
            ))}
          </ul>
          <Card>
            <div className="grid gap-6">
              <ReadProgress read={0} total={12} />
              <ReadProgress read={7} total={12} />
              <ReadProgress read={12} total={12} />
            </div>
          </Card>
        </div>
      </Section>

      <Section
        id="overlays"
        title="Overlays"
        description="Dialogs and drawers keep focus inside, close on Escape or a click outside, and return focus when they close."
      >
        <Example title="Open one">
          <Button variant="secondary" onClick={() => setOverlay('dialog')}>
            Dialog
          </Button>
          <Button variant="secondary" onClick={() => setOverlay('drawer')}>
            Drawer from the right
          </Button>
          <Button variant="secondary" onClick={() => setOverlay('sheet')}>
            Sheet from the bottom
          </Button>
        </Example>

        <Dialog
          open={overlay === 'dialog'}
          onClose={close}
          title="Verify this payment?"
          description="The student will be told their fee is paid. You can't undo this from here."
          footer={
            <>
              <Button variant="ghost" onClick={close}>
                Cancel
              </Button>
              <Button
                onClick={() => {
                  close();
                  toast.success('Payment verified');
                }}
              >
                Verify payment
              </Button>
            </>
          }
        >
          <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 text-sm">
            <dt className="text-ink-muted">Student</dt>
            <dd className="text-ink">Riya Sharma</dd>
            <dt className="text-ink-muted">Transaction ID</dt>
            <dd className="text-ink tabular-nums">432109876543</dd>
          </dl>
        </Dialog>

        <Drawer
          open={overlay === 'drawer'}
          onClose={close}
          title="Notifications"
          description="An example of the notification drawer."
        >
          <ul className="grid gap-3">
            {SAMPLE_NOTIFICATIONS.map((item) => (
              <li key={item.id}>
                <NotificationCard
                  item={item}
                  compact
                  onMarkRead={() => toast.info('Marked as read')}
                  onNavigate={close}
                />
              </li>
            ))}
          </ul>
        </Drawer>

        <Drawer
          open={overlay === 'sheet'}
          onClose={close}
          title="Filter students"
          side="bottom"
          footer={<Button onClick={close}>Show results</Button>}
        >
          <p className="text-sm leading-6 text-ink-muted">
            On phones, filters and menus rise from the bottom, where thumbs can reach them.
          </p>
        </Drawer>
      </Section>
    </>
  );
}
