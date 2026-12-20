import { zodResolver } from '@hookform/resolvers/zod';
import { QrCode, Save, Trash2, Upload, WifiOff } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { useForm } from 'react-hook-form';
import {
  UPI_QR_MAX_MB,
  upiSettingsInputSchema,
  type UpiSettings,
  type UpiSettingsFormValues,
  type UpiSettingsInput,
} from '@study-shack/shared';
import {
  Button,
  Card,
  Dialog,
  EmptyState,
  Input,
  Notice,
  Skeleton,
  SkeletonGroup,
  toast,
} from '../../../components/ui/index.ts';
import { checkPhotos, PHOTO_TYPES } from '../../../features/courses/material-photos.ts';
import { PrivateImage } from '../../../features/courses/private-image.tsx';
import {
  useRemoveUpiQr,
  useSaveUpiSettings,
  useSetUpiQr,
  useUpiSettings,
} from '../../../features/fees/fee-queries.ts';
import { ApiError, applyFieldErrors } from '../../../lib/api-client.ts';

const FIELDS = ['id', 'payeeName'] as const;

const valuesFrom = (settings: UpiSettings): UpiSettingsFormValues => ({
  id: settings.id ?? '',
  payeeName: settings.payeeName,
});

function UpiForm({ settings }: { settings: UpiSettings }) {
  const save = useSaveUpiSettings();
  const [problem, setProblem] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<UpiSettingsFormValues, unknown, UpiSettingsInput>({
    resolver: zodResolver(upiSettingsInputSchema),
    defaultValues: valuesFrom(settings),
  });

  const onSubmit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      const saved = await save.mutateAsync(values);
      reset(valuesFrom(saved));
      toast.success('UPI details saved');
    } catch (error) {
      setProblem(applyFieldErrors(error, FIELDS, (field, issue) => setError(field, issue)));
    }
  });

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="grid gap-4">
      {problem ? (
        <Notice tone="danger" title="The UPI details were not saved">
          {problem}
        </Notice>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="UPI ID"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          hint="Like name@bank. Students can copy it, or pay it from a UPI app."
          error={errors.id?.message}
          {...register('id')}
        />
        <Input
          label="Name on the account"
          autoComplete="off"
          hint="What a UPI app shows before the student pays."
          error={errors.payeeName?.message}
          {...register('payeeName')}
        />
      </div>
      <Button
        type="submit"
        variant="secondary"
        loading={isSubmitting}
        disabled={!isDirty}
        leftIcon={<Save aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        className="justify-self-start"
      >
        Save UPI details
      </Button>
    </form>
  );
}

function QrControl({ settings }: { settings: UpiSettings }) {
  const setQr = useSetUpiQr();
  const removeQr = useRemoveUpiQr();
  const picker = useRef<HTMLInputElement>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  const say = (error: unknown): void =>
    setProblem(
      error instanceof ApiError ? error.message : 'That did not work. Check your connection.',
    );

  const handleFile = (event: ChangeEvent<HTMLInputElement>): void => {
    const file = event.currentTarget.files?.[0];
    // Clear the picker, so choosing the same file again still fires this handler.
    event.currentTarget.value = '';
    if (!file) return;
    const complaint = checkPhotos([file], 1, UPI_QR_MAX_MB);
    setProblem(complaint);
    if (complaint) return;
    setQr.mutate(file, {
      onSuccess: () => toast.success('QR code saved'),
      onError: say,
    });
  };

  const remove = (): void => {
    removeQr.mutate(undefined, {
      onSuccess: () => {
        setConfirming(false);
        toast.success('QR code removed');
      },
      onError: (error) => {
        setConfirming(false);
        say(error);
      },
    });
  };

  return (
    <div className="grid gap-4 border-t border-line pt-6 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-start">
      {settings.qr ? (
        <PrivateImage
          url={settings.qr.url}
          alt="The academy’s UPI QR code"
          width={settings.qr.width}
          height={settings.qr.height}
          natural
          className="w-40 rounded-control border border-line"
        />
      ) : (
        <div className="grid size-40 place-items-center rounded-control border border-dashed border-ink-muted/50 text-ink-muted">
          <QrCode aria-hidden="true" className="size-10" strokeWidth={1.25} />
        </div>
      )}
      <div className="grid gap-3">
        <div>
          <p className="font-medium text-ink">QR code</p>
          <p className="mt-1 text-sm leading-6 text-ink-muted">
            {settings.qr
              ? 'Students scan this on the pay screen. A fee reminder keeps the code it was sent with, so replacing it here changes only later reminders.'
              : 'Upload the QR code from your UPI app (a screenshot is fine). Students scan it on the pay screen.'}{' '}
            JPEG, PNG or WebP, at most {UPI_QR_MAX_MB} MB.
          </p>
        </div>
        {problem ? <Notice tone="danger">{problem}</Notice> : null}
        <input
          ref={picker}
          type="file"
          accept={PHOTO_TYPES}
          onChange={handleFile}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
        />
        <div className="flex flex-wrap gap-3">
          <Button
            variant="secondary"
            size="sm"
            loading={setQr.isPending}
            onClick={() => picker.current?.click()}
            leftIcon={<Upload aria-hidden="true" className="size-4" strokeWidth={1.5} />}
          >
            {settings.qr ? 'Replace the QR code' : 'Upload a QR code'}
          </Button>
          {settings.qr ? (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirming(true)}
              leftIcon={<Trash2 aria-hidden="true" className="size-4" strokeWidth={1.5} />}
            >
              Remove
            </Button>
          ) : null}
        </div>
      </div>

      <Dialog
        open={confirming}
        onClose={() => setConfirming(false)}
        title="Remove the QR code?"
        description="Fee reminders already sent keep their copy. New reminders will show only the UPI ID, until you upload a code again."
        footer={
          <>
            <Button variant="ghost" data-autofocus onClick={() => setConfirming(false)}>
              Keep it
            </Button>
            <Button variant="danger" loading={removeQr.isPending} onClick={remove}>
              Remove
            </Button>
          </>
        }
      >
        {null}
      </Dialog>
    </div>
  );
}

// Settings → where students pay: the UPI ID, the name on the account and the QR code.
// Each fee reminder copies these, so a student always sees what they were sent.
export function UpiSettingsCard() {
  const settings = useUpiSettings();

  return (
    <Card>
      <h3 className="font-display text-heading font-medium text-ink">Fee payments by UPI</h3>
      <p className="mt-1 text-sm leading-6 text-ink-muted">
        Where students send their fees. They pay from their own UPI app and report the transaction
        ID; you check it against your bank and verify it under Fees.
      </p>
      <div className="mt-6">
        {settings.isPending ? (
          <SkeletonGroup label="Loading the UPI details" className="grid gap-4">
            <Skeleton className="h-14 rounded-control" />
            <Skeleton className="h-40 rounded-control" />
          </SkeletonGroup>
        ) : settings.isError ? (
          <EmptyState
            tone="danger"
            icon={WifiOff}
            title="The UPI details could not load"
            description="Check your connection and try again."
            action={
              <Button variant="secondary" onClick={() => void settings.refetch()}>
                Try again
              </Button>
            }
          />
        ) : (
          <div className="grid gap-6">
            {!settings.data.id && !settings.data.qr ? (
              <Notice tone="warning" title="Students have nothing to pay with yet">
                Add your UPI ID or a QR code before you send the first fee reminder.
              </Notice>
            ) : null}
            <UpiForm settings={settings.data} />
            <QrControl settings={settings.data} />
          </div>
        )}
      </div>
    </Card>
  );
}
