import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Save, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  academySettingsInputSchema,
  SLOT_MINUTES_CHOICES,
  type AcademySettings,
  type AcademySettingsFormValues,
  type AcademySettingsInput,
} from '@study-shack/shared';
import {
  Button,
  Card,
  EmptyState,
  Input,
  Notice,
  Select,
  Skeleton,
  SkeletonGroup,
  Textarea,
  toast,
  type SelectOption,
} from '../../../components/ui/index.ts';
import { apiGet, apiPut, applyFieldErrors } from '../../../lib/api-client.ts';
import { AttendanceSettingsCard } from './attendance-settings-card.tsx';
import { UpiSettingsCard } from './upi-settings-card.tsx';

const FIELDS = [
  'academyName',
  'contact.phone',
  'contact.email',
  'contact.address',
  'appointments.slotMinutes',
  'appointments.bookingWindowDays',
  'appointments.minNoticeHours',
] as const;

const SLOT_LENGTHS: ReadonlyArray<SelectOption> = SLOT_MINUTES_CHOICES.map((minutes) => ({
  value: String(minutes),
  label: minutes === 60 ? '1 hour' : `${minutes} minutes`,
}));

const valuesFrom = (settings: AcademySettings): AcademySettingsFormValues => ({
  academyName: settings.academyName,
  contact: {
    phone: settings.contact.phone ?? '',
    email: settings.contact.email ?? '',
    address: settings.contact.address,
  },
  appointments: { ...settings.appointments },
});

function SettingsForm({ settings }: { settings: AcademySettings }) {
  const client = useQueryClient();
  const [problem, setProblem] = useState<string | null>(null);

  const save = useMutation({
    mutationFn: (input: AcademySettingsInput) => apiPut<AcademySettings>('/admin/settings', input),
    onSuccess: (saved) => {
      client.setQueryData(['admin', 'settings'], saved);
      // The website's footer and Contact page show these details.
      void client.invalidateQueries({ queryKey: ['public', 'academy'] });
      // The booking rules decide which times the Book a visit page offers.
      void client.invalidateQueries({ queryKey: ['appointments', 'slots'] });
      void client.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
    },
  });

  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<AcademySettingsFormValues, unknown, AcademySettingsInput>({
    resolver: zodResolver(academySettingsInputSchema),
    defaultValues: valuesFrom(settings),
  });

  const onSubmit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      const saved = await save.mutateAsync(values);
      reset(valuesFrom(saved));
      toast.success('Settings saved');
    } catch (error) {
      setProblem(
        applyFieldErrors(error, FIELDS, (field, fieldError) => setError(field, fieldError)),
      );
    }
  });

  return (
    <form onSubmit={(event) => void onSubmit(event)} noValidate className="grid gap-6">
      {problem ? (
        <Notice tone="danger" title="The settings were not saved">
          {problem}
        </Notice>
      ) : null}

      <Card>
        <h3 className="font-display text-heading font-medium text-ink">The academy</h3>
        <p className="mt-1 text-sm leading-6 text-ink-muted">
          These details show in the website&apos;s footer and on the Contact us page. Leave a field
          empty to keep it off the website.
        </p>
        <div className="mt-6 grid gap-4">
          <Input
            label="Academy name"
            error={errors.academyName?.message}
            {...register('academyName')}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Main phone (optional)"
              type="tel"
              inputMode="tel"
              error={errors.contact?.phone?.message}
              {...register('contact.phone')}
            />
            <Input
              label="Main email (optional)"
              type="email"
              inputMode="email"
              error={errors.contact?.email?.message}
              {...register('contact.email')}
            />
          </div>
          <Textarea
            label="Main address (optional)"
            rows={3}
            error={errors.contact?.address?.message}
            {...register('contact.address')}
          />
        </div>
      </Card>

      <Card>
        <h3 className="font-display text-heading font-medium text-ink">Booking a visit</h3>
        <p className="mt-1 text-sm leading-6 text-ink-muted">
          The rules for meetings booked from the website, at every branch. The hours themselves are
          set on each branch&apos;s page.
        </p>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <Controller
            control={control}
            name="appointments.slotMinutes"
            render={({ field }) => (
              <Select
                label="Length of a meeting"
                value={field.value === undefined ? '' : String(field.value)}
                onChange={(value) => field.onChange(Number(value))}
                options={SLOT_LENGTHS}
                error={errors.appointments?.slotMinutes?.message}
              />
            )}
          />
          <Input
            label="Book up to (days ahead)"
            type="number"
            inputMode="numeric"
            min={1}
            max={90}
            error={errors.appointments?.bookingWindowDays?.message}
            {...register('appointments.bookingWindowDays', { valueAsNumber: true })}
          />
          <Input
            label="Notice needed (hours)"
            type="number"
            inputMode="numeric"
            min={0}
            max={168}
            error={errors.appointments?.minNoticeHours?.message}
            {...register('appointments.minNoticeHours', { valueAsNumber: true })}
          />
        </div>
        <p className="mt-4 text-sm leading-6 text-ink-muted">
          Changing the length of a meeting leaves bookings already made as they are. A visitor
          cannot book a time that is closer than the notice you need.
        </p>
      </Card>

      <Button
        type="submit"
        loading={isSubmitting}
        disabled={!isDirty}
        leftIcon={<Save aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        className="justify-self-start"
      >
        Save settings
      </Button>
    </form>
  );
}

// The admin's Settings screen: the academy's name and contact details, and the rules for
// booking a visit, then where students pay their fees (UPI), which saves on its own.
export function AdminSettingsPage() {
  const settings = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: ({ signal }) => apiGet<AcademySettings>('/admin/settings', signal),
  });

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      <header>
        <h2 className="font-display text-title font-semibold text-ink">Settings</h2>
        <p className="mt-1 text-ink-muted">Details about the academy as a whole.</p>
      </header>

      {settings.isPending ? (
        <SkeletonGroup label="Loading the settings">
          <Skeleton className="h-96 rounded-card" />
          <Skeleton className="mt-6 h-56 rounded-card" />
        </SkeletonGroup>
      ) : settings.isError ? (
        <Card padded={false}>
          <EmptyState
            tone="danger"
            icon={WifiOff}
            title="The settings could not load"
            description="Check your connection and try again."
            action={
              <Button variant="secondary" onClick={() => void settings.refetch()}>
                Try again
              </Button>
            }
          />
        </Card>
      ) : (
        <SettingsForm settings={settings.data} />
      )}

      <UpiSettingsCard />
      <AttendanceSettingsCard />
    </div>
  );
}
