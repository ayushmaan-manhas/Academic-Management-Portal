import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, ImagePlus, Send, X } from 'lucide-react';
import { useId, useRef, useState, type ChangeEvent } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import {
  MAX_NOTIFICATION_IMAGES,
  NOTIFICATION_IMAGE_MAX_MB,
  notificationMessageSchema,
  type Audience,
  type NotificationMessageFormValues,
  type NotificationMessageInput,
} from '@study-shack/shared';
import {
  Button,
  ButtonLink,
  Card,
  Dialog,
  Input,
  Notice,
  Switch,
  Textarea,
  toast,
} from '../../../components/ui/index.ts';
import { checkPhotos, PHOTO_TYPES } from '../../../features/courses/material-photos.ts';
import {
  AudiencePicker,
  EMPTY_AUDIENCE,
  toAudience,
  type AudienceDraft,
} from '../../../features/notifications/audience-picker.tsx';
import {
  useAudiencePreview,
  useSendNotification,
} from '../../../features/notifications/notification-queries.ts';
import { ApiError } from '../../../lib/api-client.ts';
import { formatFileSize } from '../../../lib/format.ts';

const students = (count: number): string => (count === 1 ? '1 student' : `${count} students`);

// What is about to be sent, held while the teacher confirms it.
interface Pending {
  message: NotificationMessageInput;
  audience: Audience;
}

// Write a message and send it: to everyone, a course, a class, a branch or chosen
// students. It lands in each student's notifications at once, and by email too if asked.
export function AdminComposePage() {
  const navigate = useNavigate();
  const formId = useId();
  const send = useSendNotification();
  const picker = useRef<HTMLInputElement>(null);

  const [audience, setAudience] = useState<AudienceDraft>(EMPTY_AUDIENCE);
  const [audienceProblem, setAudienceProblem] = useState<string | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [photoProblem, setPhotoProblem] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Kept after the dialog closes, so it still shows the details while it fades out.
  const [pending, setPending] = useState<Pending | null>(null);
  const [confirming, setConfirming] = useState(false);

  const {
    register,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<NotificationMessageFormValues, unknown, NotificationMessageInput>({
    resolver: zodResolver(notificationMessageSchema),
    defaultValues: { title: '', body: '', link: '', sendEmail: false },
  });

  // The count for the confirmation. It is the same request the picker made, so it
  // comes from the cache.
  const preview = useAudiencePreview(pending?.audience ?? null);

  const changeAudience = (next: AudienceDraft): void => {
    setAudience(next);
    setAudienceProblem(null);
  };

  const review = handleSubmit(
    (message) => {
      setProblem(null);
      const chosen = toAudience(audience);
      if (!chosen) {
        setAudienceProblem(
          audience.kind === 'students'
            ? 'Choose at least one student.'
            : 'Finish choosing who the message is for.',
        );
        setProblem('Some details need a look. Each one is marked below.');
        return;
      }
      setPending({ message, audience: chosen });
      setConfirming(true);
    },
    () => setProblem('Some details need a look. Each one is marked below.'),
  );

  const sendNow = (): void => {
    if (!pending) return;
    send.mutate(
      { ...pending.message, audience: pending.audience, files },
      {
        onSuccess: (sent) => {
          toast.success(`Sent to ${students(sent.recipientCount)}`, {
            description: sent.sendEmail ? 'The emails are on their way too.' : undefined,
          });
          void navigate(`/admin/notifications/${sent.id}`);
        },
        onError: (error) => {
          setConfirming(false);
          if (!(error instanceof ApiError)) {
            setProblem('Something went wrong. Please try again.');
            return;
          }
          let placed = false;
          for (const [field, messages] of Object.entries(error.fields ?? {})) {
            const text = messages[0];
            if (!text) continue;
            if (field === 'title' || field === 'body' || field === 'link') {
              setError(field, { message: text });
              placed = true;
            } else if (field.startsWith('audience')) {
              setAudienceProblem(text);
              placed = true;
            }
          }
          setProblem(
            placed ? 'Some details need a look. Each one is marked below.' : error.message,
          );
        },
      },
    );
  };

  const handleFiles = (event: ChangeEvent<HTMLInputElement>): void => {
    const chosen = [...(event.currentTarget.files ?? [])];
    // Clear the picker, so choosing the same file again still fires this handler.
    event.currentTarget.value = '';
    if (chosen.length === 0) return;
    const complaint = checkPhotos(
      chosen,
      MAX_NOTIFICATION_IMAGES - files.length,
      NOTIFICATION_IMAGE_MAX_MB,
    );
    setPhotoProblem(complaint);
    if (!complaint) setFiles((current) => [...current, ...chosen]);
  };

  const count = preview.data?.count;
  const withEmail = preview.data?.withEmail ?? 0;

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <div>
        <ButtonLink
          to="/admin/notifications?tab=sent"
          variant="ghost"
          size="sm"
          leftIcon={<ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />}
        >
          Sent messages
        </ButtonLink>
      </div>
      <header>
        <h2 className="font-display text-title font-semibold text-ink">Write a message</h2>
        <p className="mt-1 text-ink-muted">
          It appears in each student’s notifications the moment you send it. Parents read it with
          their child’s login.
        </p>
      </header>

      <Card>
        <form
          id={formId}
          onSubmit={(event) => void review(event)}
          noValidate
          className="grid gap-7"
        >
          {problem ? (
            <Notice tone="danger" title="The message was not sent">
              {problem}
            </Notice>
          ) : null}

          <AudiencePicker value={audience} onChange={changeAudience} error={audienceProblem} />

          <fieldset className="grid gap-5 border-t border-line pt-6">
            <legend className="sr-only">The message</legend>
            <Input
              label="Title"
              autoComplete="off"
              error={errors.title?.message}
              {...register('title')}
            />
            <Textarea
              label="Message"
              rows={7}
              hint="Line breaks are kept, and web addresses become links."
              error={errors.body?.message}
              {...register('body')}
            />
            <Input
              label="Link (optional)"
              type="url"
              inputMode="url"
              autoComplete="off"
              hint="A web address to open from the message, starting with https://"
              error={errors.link?.message}
              {...register('link')}
            />
          </fieldset>

          <fieldset className="grid gap-3 border-t border-line pt-6">
            <legend className="sr-only">Photos</legend>
            <p className="font-medium text-ink">Photos (optional)</p>
            <p className="text-sm leading-6 text-ink-muted">
              Up to {MAX_NOTIFICATION_IMAGES}, each at most {NOTIFICATION_IMAGE_MAX_MB} MB (JPEG,
              PNG or WebP). Only the students the message goes to can open them.
            </p>
            {photoProblem ? <Notice tone="danger">{photoProblem}</Notice> : null}
            {files.length > 0 ? (
              <ul aria-label="Chosen photos" className="grid gap-2">
                {files.map((file, index) => (
                  <li
                    // Two chosen files can share a name, so the position is part of the key.
                    key={`${file.name}-${index}`}
                    className="flex items-center justify-between gap-3 rounded-control border border-line bg-glass py-1.5 pr-1.5 pl-4"
                  >
                    <span className="min-w-0 text-sm text-ink">
                      <span className="block truncate">{file.name}</span>
                      <span className="text-ink-muted">{formatFileSize(file.size)}</span>
                    </span>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Leave out ${file.name}`}
                      onClick={() =>
                        setFiles((current) => current.filter((_, position) => position !== index))
                      }
                    >
                      <X aria-hidden="true" className="size-4" strokeWidth={1.5} />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            <input
              ref={picker}
              type="file"
              accept={PHOTO_TYPES}
              multiple
              onChange={handleFiles}
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
            />
            <div>
              <Button
                variant="secondary"
                size="sm"
                disabled={files.length >= MAX_NOTIFICATION_IMAGES}
                onClick={() => picker.current?.click()}
                leftIcon={<ImagePlus aria-hidden="true" className="size-4" strokeWidth={1.5} />}
              >
                {files.length === 0 ? 'Choose photos' : 'Choose more photos'}
              </Button>
            </div>
          </fieldset>

          <div className="border-t border-line pt-6">
            <Switch
              label="Also send it by email"
              description="To each student’s address and the parent’s, where we have one."
              {...register('sendEmail')}
            />
          </div>

          <div className="flex flex-wrap justify-end gap-3 border-t border-line pt-6">
            <ButtonLink to="/admin/notifications?tab=sent" variant="ghost">
              Cancel
            </ButtonLink>
            <Button
              type="submit"
              leftIcon={<Send aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            >
              Review and send
            </Button>
          </div>
        </form>
      </Card>

      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Send this message?"
        description="It cannot be changed or taken back once it is sent."
        footer={
          <>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Keep editing
            </Button>
            <Button
              data-autofocus
              loading={send.isPending}
              disabled={count === undefined || count === 0}
              onClick={sendNow}
              leftIcon={<Send aria-hidden="true" className="size-5" strokeWidth={1.5} />}
            >
              Send now
            </Button>
          </>
        }
      >
        {pending ? (
          <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-5 gap-y-3 text-sm">
            <dt className="text-ink-muted">Title</dt>
            <dd className="font-medium break-words text-ink">{pending.message.title}</dd>
            <dt className="text-ink-muted">To</dt>
            <dd className="text-ink">
              {preview.isError
                ? 'The students could not be counted. Close this and try again.'
                : preview.data === undefined
                  ? 'Counting the students…'
                  : count === 0
                    ? 'Nobody: no active student matches this choice.'
                    : `${preview.data.label} (${students(preview.data.count)})`}
            </dd>
            {files.length > 0 ? (
              <>
                <dt className="text-ink-muted">Photos</dt>
                <dd className="text-ink">{files.length}</dd>
              </>
            ) : null}
            <dt className="text-ink-muted">Email</dt>
            <dd className="text-ink">
              {!pending.message.sendEmail
                ? 'Not sent by email'
                : withEmail === 0
                  ? 'Asked for, but none of them has an email address on file'
                  : `Also emailed to ${withEmail === 1 ? '1 family' : `${withEmail} families`}`}
            </dd>
          </dl>
        ) : null}
      </Dialog>
    </div>
  );
}
