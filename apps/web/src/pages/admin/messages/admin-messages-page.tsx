import { zodResolver } from '@hookform/resolvers/zod';
import {
  Archive,
  ArchiveRestore,
  Inbox,
  Mail,
  MailOpen,
  Phone,
  Reply,
  Save,
  Send,
  type LucideIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useSearchParams } from 'react-router';
import {
  contactReplySchema,
  type ContactMessage,
  type ContactReplyInput,
  type ContactStatus,
} from '@study-shack/shared';
import {
  Badge,
  Button,
  ChoiceChips,
  DataTable,
  Drawer,
  Notice,
  Pagination,
  Textarea,
  toast,
  type BadgeTone,
  type ChipOption,
  type Column,
} from '../../../components/ui/index.ts';
import {
  MESSAGE_PAGE_SIZE,
  useContactMessages,
  useReplyToMessage,
  useUpdateMessage,
  type MessageSearch,
} from '../../../features/contact/contact-queries.ts';
import { ApiError } from '../../../lib/api-client.ts';
import { formatDateTime } from '../../../lib/dates.ts';
import { formatPhone, telHref } from '../../../lib/format.ts';

// Each status has its own icon and word, so it never depends on colour alone.
const STATUS: Record<ContactStatus, { label: string; tone: BadgeTone; icon: LucideIcon }> = {
  new: { label: 'New', tone: 'info', icon: Mail },
  replied: { label: 'Replied', tone: 'success', icon: Reply },
  closed: { label: 'Closed', tone: 'neutral', icon: Archive },
};

const FILTERS: ReadonlyArray<ChipOption<MessageSearch['status']>> = [
  { value: 'all', label: 'All' },
  { value: 'new', label: 'New' },
  { value: 'replied', label: 'Replied' },
  { value: 'closed', label: 'Closed' },
];

function StatusBadge({ status }: { status: ContactStatus }) {
  const { label, tone, icon } = STATUS[status];
  return (
    <Badge tone={tone} icon={icon}>
      {label}
    </Badge>
  );
}

const errorText = (error: unknown, fallback: string): string =>
  error instanceof ApiError ? error.message : fallback;

// One message, opened in a drawer: read it, reply by email, keep a private note, close it.
function MessageDetail({
  message,
  onChange,
}: {
  message: ContactMessage;
  onChange: (next: ContactMessage) => void;
}) {
  const update = useUpdateMessage();
  const reply = useReplyToMessage();
  const [note, setNote] = useState(message.adminNote);
  const [problem, setProblem] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ContactReplyInput>({
    resolver: zodResolver(contactReplySchema),
    defaultValues: { body: '' },
  });

  const sendReply = handleSubmit((values) => {
    setProblem(null);
    reply.mutate(
      { id: message.id, body: values.body },
      {
        onSuccess: (saved) => {
          onChange(saved);
          reset({ body: '' });
          toast.success(`Reply sent to ${message.email}`);
        },
        onError: (error) => setProblem(errorText(error, 'The reply could not be sent.')),
      },
    );
  });

  const change = (fields: { status?: ContactStatus; adminNote?: string }, done: string): void => {
    setProblem(null);
    update.mutate(
      { id: message.id, ...fields },
      {
        onSuccess: (saved) => {
          onChange(saved);
          toast.success(done);
        },
        onError: (error) => setProblem(errorText(error, 'The change could not be saved.')),
      },
    );
  };

  return (
    <div className="grid gap-6">
      {problem ? <Notice tone="danger">{problem}</Notice> : null}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <StatusBadge status={message.status} />
        <span className="text-sm text-ink-muted">{formatDateTime(message.createdAt)}</span>
      </div>

      <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-5 gap-y-2.5 text-sm">
        <dt className="text-ink-muted">From</dt>
        <dd className="text-ink">{message.name}</dd>
        <dt className="text-ink-muted">Email</dt>
        <dd className="min-w-0">
          <a
            href={`mailto:${message.email}`}
            className="rounded-sm break-all text-ink underline-offset-4 hover:underline"
          >
            {message.email}
          </a>
        </dd>
        <dt className="text-ink-muted">Phone</dt>
        <dd>
          <a
            href={telHref(message.phone)}
            className="inline-flex items-center gap-1.5 rounded-sm text-ink underline-offset-4 hover:underline"
          >
            <Phone aria-hidden="true" className="size-4 text-brand" strokeWidth={1.5} />
            {formatPhone(message.phone)}
          </a>
        </dd>
        <dt className="text-ink-muted">Branch</dt>
        <dd className="text-ink">{message.branch?.name ?? 'No particular branch'}</dd>
      </dl>

      <section aria-label="The message" className="glass rounded-control p-4">
        <h3 className="font-medium text-ink">{message.subject}</h3>
        <p className="mt-2 text-sm leading-7 whitespace-pre-line text-ink-muted">
          {message.message}
        </p>
      </section>

      {message.replies.length > 0 ? (
        <section aria-labelledby="replies-title">
          <h3 id="replies-title" className="text-sm font-medium text-ink">
            Replies sent
          </h3>
          <ol className="mt-3 grid gap-3">
            {message.replies.map((item) => (
              <li key={item.sentAt} className="rounded-control border border-line p-4">
                <p className="text-xs text-ink-muted">
                  {formatDateTime(item.sentAt)}
                  {item.sentByName ? `, by ${item.sentByName}` : ''}
                </p>
                <p className="mt-2 text-sm leading-7 whitespace-pre-line text-ink">{item.body}</p>
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      <form onSubmit={(event) => void sendReply(event)} noValidate className="grid gap-3">
        <Textarea
          label="Reply by email"
          rows={5}
          hint={`Goes to ${message.email}, and marks the message as replied`}
          error={errors.body?.message}
          {...register('body')}
        />
        <Button
          type="submit"
          loading={reply.isPending}
          leftIcon={<Send aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          className="justify-self-start"
        >
          Send reply
        </Button>
      </form>

      <div className="grid gap-3">
        <Textarea
          label="Private note"
          rows={3}
          maxLength={2000}
          hint="Only you see this"
          value={note}
          onChange={(event) => setNote(event.currentTarget.value)}
        />
        <Button
          variant="secondary"
          disabled={note.trim() === message.adminNote}
          loading={update.isPending && update.variables?.adminNote !== undefined}
          onClick={() => change({ adminNote: note }, 'Note saved')}
          leftIcon={<Save aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          className="justify-self-start"
        >
          Save note
        </Button>
      </div>

      <div className="border-t border-line pt-5">
        {message.status === 'closed' ? (
          <Button
            variant="secondary"
            loading={update.isPending && update.variables?.status !== undefined}
            onClick={() => change({ status: 'new' }, 'Message reopened')}
            leftIcon={<ArchiveRestore aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Reopen
          </Button>
        ) : (
          <Button
            variant="secondary"
            loading={update.isPending && update.variables?.status !== undefined}
            onClick={() => change({ status: 'closed' }, 'Message closed')}
            leftIcon={<Archive aria-hidden="true" className="size-5" strokeWidth={1.5} />}
          >
            Close this message
          </Button>
        )}
      </div>
    </div>
  );
}

// The admin's Messages screen: everything sent from the website's Contact us form.
export function AdminMessagesPage() {
  // The dashboard's "New messages" tile opens this list with "?status=new". The address
  // is read once, as the list opens.
  const [params] = useSearchParams();
  const [search, setSearch] = useState<MessageSearch>(() => {
    const asked = FILTERS.find((filter) => filter.value === params.get('status'));
    return { status: asked?.value ?? 'all', page: 1 };
  });
  const [open, setOpen] = useState<ContactMessage | null>(null);
  const messages = useContactMessages(search);
  const total = messages.data?.meta.total ?? 0;

  const columns: ReadonlyArray<Column<ContactMessage>> = [
    {
      id: 'from',
      header: 'From',
      primary: true,
      cell: (message) => (
        <span className="block min-w-0">
          <span className="block font-medium text-ink">{message.name}</span>
          <span className="block truncate text-sm text-ink-muted">{message.email}</span>
        </span>
      ),
    },
    {
      id: 'subject',
      header: 'Subject',
      cell: (message) => <span className="line-clamp-2 max-w-xs">{message.subject}</span>,
    },
    { id: 'branch', header: 'Branch', cell: (message) => message.branch?.name ?? 'None' },
    { id: 'received', header: 'Received', cell: (message) => formatDateTime(message.createdAt) },
    { id: 'status', header: 'Status', cell: (message) => <StatusBadge status={message.status} /> },
    {
      id: 'actions',
      header: 'Actions',
      align: 'right',
      cell: (message) => (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setOpen(message)}
          leftIcon={<MailOpen aria-hidden="true" className="size-4" strokeWidth={1.5} />}
        >
          Open
          <span className="sr-only">the message from {message.name}</span>
        </Button>
      ),
    },
  ];

  return (
    <div className="grid gap-6">
      <header>
        <h2 className="font-display text-title font-semibold text-ink">Messages</h2>
        <p className="mt-1 text-ink-muted">
          Sent from the website&apos;s Contact us page. Each one is also emailed to you.
        </p>
      </header>

      <ChoiceChips
        label="Show"
        options={FILTERS}
        value={search.status}
        onChange={(status) => setSearch({ status, page: 1 })}
      />

      <DataTable
        caption={
          search.status === 'all' ? 'All messages' : `${STATUS[search.status].label} messages`
        }
        columns={columns}
        rows={messages.data?.items}
        getRowId={(message) => message.id}
        isLoading={messages.isPending}
        error={messages.isError ? errorText(messages.error, 'The messages could not load.') : null}
        onRetry={() => void messages.refetch()}
        empty={
          search.status === 'all'
            ? {
                icon: Inbox,
                title: 'No messages yet',
                description:
                  'When someone writes to you from the Contact us page, their message appears here.',
              }
            : {
                icon: Inbox,
                title: `No ${STATUS[search.status].label.toLowerCase()} messages`,
                description: 'Choose “All” to see every message.',
                action: (
                  <Button variant="secondary" onClick={() => setSearch({ status: 'all', page: 1 })}>
                    Show all
                  </Button>
                ),
              }
        }
      />

      {total > MESSAGE_PAGE_SIZE ? (
        <Pagination
          page={search.page}
          limit={MESSAGE_PAGE_SIZE}
          total={total}
          onPageChange={(page) => setSearch((current) => ({ ...current, page }))}
        />
      ) : null}

      <Drawer
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open ? `Message from ${open.name}` : 'Message'}
      >
        {/* The key gives each message its own note and reply boxes. */}
        {open ? <MessageDetail key={open.id} message={open} onChange={setOpen} /> : null}
      </Drawer>
    </div>
  );
}
