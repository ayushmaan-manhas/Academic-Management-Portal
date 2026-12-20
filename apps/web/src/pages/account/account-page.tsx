import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { KeyRound, Laptop, LogOut, Palette, Smartphone, WifiOff } from 'lucide-react';
import type { ReactNode } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import {
  changePasswordSchema,
  type AuthSession,
  type DeviceSession,
  type ThemeChoice,
} from '@study-shack/shared';
import { useTheme } from '../../app/theme/theme-provider.tsx';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Notice,
  PasswordInput,
  ReduceMotionSwitch,
  Select,
  Skeleton,
  SkeletonGroup,
  toast,
  type SelectOption,
} from '../../components/ui/index.ts';
import { PasswordStrength } from '../../components/ui/password-strength.tsx';
import { applySession, useAuth } from '../../features/auth/auth-store.ts';
import { ApiError, apiDelete, apiGet, apiPost, applyFieldErrors } from '../../lib/api-client.ts';
import { formatDateTime } from '../../lib/dates.ts';

// "Account and security", in both portals: change the password, see which devices
// are signed in, and choose the theme and motion settings.
export function AccountPage() {
  const { user } = useAuth();

  return (
    <div className="mx-auto grid max-w-3xl gap-6">
      {user?.mustChangePassword ? (
        <Notice tone="warning" title="Choose your own password to continue">
          The academy gave you a temporary password. Enter it as the current password, then pick a
          new one of your own. The rest of the portal opens after that.
        </Notice>
      ) : null}
      <ChangePasswordCard />
      <DevicesCard />
      <AppearanceCard />
    </div>
  );
}

function SectionCard({
  icon,
  title,
  description,
  children,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <Card>
      <div className="flex items-start gap-3">
        <span className="glass grid size-10 shrink-0 place-items-center rounded-full text-brand">
          {icon}
        </span>
        <div>
          <h2 className="font-display text-heading font-medium text-ink">{title}</h2>
          <p className="mt-1 text-sm leading-6 text-ink-muted">{description}</p>
        </div>
      </div>
      <div className="mt-6">{children}</div>
    </Card>
  );
}

const passwordFormSchema = changePasswordSchema
  .safeExtend({ confirm: z.string().min(1, 'Type the new password again.') })
  .refine((value) => value.newPassword === value.confirm, {
    path: ['confirm'],
    message: 'The two passwords do not match.',
  });
type PasswordFormValues = z.infer<typeof passwordFormSchema>;

function ChangePasswordCard() {
  const queryClient = useQueryClient();
  const {
    register,
    handleSubmit,
    control,
    reset,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<PasswordFormValues>({
    resolver: zodResolver(passwordFormSchema),
    defaultValues: { currentPassword: '', newPassword: '', confirm: '' },
  });
  const newPassword = useWatch({ control, name: 'newPassword' });

  const onSubmit = handleSubmit(async (values) => {
    try {
      const session = await apiPost<AuthSession>('/auth/change-password', {
        currentPassword: values.currentPassword,
        newPassword: values.newPassword,
      });
      // The API sends a fresh access token: tokens from before the change stop working.
      applySession(session);
      reset();
      toast.success('Password changed', {
        description: 'Every other device has been signed out.',
      });
      void queryClient.invalidateQueries({ queryKey: ['auth', 'sessions'] });
    } catch (error) {
      const message = applyFieldErrors(error, ['currentPassword', 'newPassword'], setError);
      if (message) setError('root', { message });
    }
  });

  return (
    <SectionCard
      icon={<KeyRound aria-hidden="true" className="size-5" strokeWidth={1.5} />}
      title="Change password"
      description="Changing it signs out every other device that is using this account."
    >
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="grid gap-4">
        {errors.root?.message ? <Notice tone="danger">{errors.root.message}</Notice> : null}
        <PasswordInput
          label="Current password"
          autoComplete="current-password"
          error={errors.currentPassword?.message}
          {...register('currentPassword')}
        />
        <div>
          <PasswordInput
            label="New password"
            autoComplete="new-password"
            error={errors.newPassword?.message}
            {...register('newPassword')}
          />
          <PasswordStrength password={newPassword} />
        </div>
        <PasswordInput
          label="New password again"
          autoComplete="new-password"
          error={errors.confirm?.message}
          {...register('confirm')}
        />
        <div>
          <Button type="submit" loading={isSubmitting}>
            {isSubmitting ? 'Saving' : 'Change password'}
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}

function DevicesCard() {
  const queryClient = useQueryClient();
  const devices = useQuery({
    queryKey: ['auth', 'sessions'],
    queryFn: ({ signal }) => apiGet<DeviceSession[]>('/auth/sessions', signal),
  });

  const signOutDevice = useMutation({
    mutationFn: (id: string) => apiDelete(`/auth/sessions/${id}`),
    onSuccess: () => {
      toast.success('That device is signed out');
    },
    onError: (error) => {
      toast.error("Couldn't sign that device out", {
        description: error instanceof ApiError ? error.message : 'Please try again.',
      });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['auth', 'sessions'] }),
  });

  return (
    <SectionCard
      icon={<Laptop aria-hidden="true" className="size-5" strokeWidth={1.5} />}
      title="Devices"
      description="Everywhere this account is signed in. Sign out any device you do not recognise, then change your password."
    >
      {devices.isPending ? (
        <SkeletonGroup label="Loading your devices" className="grid gap-3">
          {[0, 1].map((row) => (
            <Skeleton key={row} className="h-[4.5rem] w-full rounded-control" />
          ))}
        </SkeletonGroup>
      ) : devices.isError ? (
        <EmptyState
          tone="danger"
          icon={WifiOff}
          title="Couldn't load your devices"
          description={devices.error.message}
          action={
            <Button variant="secondary" size="sm" onClick={() => void devices.refetch()}>
              Try again
            </Button>
          }
          className="py-6"
        />
      ) : (
        <ul className="grid gap-3">
          {devices.data.map((device) => {
            const Icon = /Android|iOS/.test(device.device) ? Smartphone : Laptop;
            return (
              <li
                key={device.id}
                className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-control border border-line bg-surface-sunken/50 p-4"
              >
                <Icon
                  aria-hidden="true"
                  className="size-6 shrink-0 text-ink-muted"
                  strokeWidth={1.5}
                />
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
                    {device.device}
                    {device.current ? <Badge tone="success">This device</Badge> : null}
                  </p>
                  <p className="mt-0.5 text-xs leading-5 text-ink-muted">
                    Signed in {formatDateTime(device.signedInAt)}
                    {device.current ? '' : ` · Last active ${formatDateTime(device.lastUsedAt)}`}
                  </p>
                </div>
                {device.current ? null : (
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={signOutDevice.isPending && signOutDevice.variables === device.id}
                    onClick={() => signOutDevice.mutate(device.id)}
                    leftIcon={<LogOut aria-hidden="true" className="size-4" strokeWidth={1.5} />}
                    aria-label={`Sign out ${device.device}`}
                  >
                    Sign out
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
}

const themeOptions: ReadonlyArray<SelectOption<ThemeChoice>> = [
  { value: 'system', label: 'Match this device' },
  { value: 'dark', label: 'Dark' },
  { value: 'light', label: 'Light' },
];

function AppearanceCard() {
  const { choice, setChoice } = useTheme();

  return (
    <SectionCard
      icon={<Palette aria-hidden="true" className="size-5" strokeWidth={1.5} />}
      title="Appearance"
      description="These choices are saved to your account, so they follow you to your other devices."
    >
      <div className="grid gap-5 sm:grid-cols-2 sm:items-center">
        <Select
          label="Theme"
          value={choice}
          onChange={(value) => setChoice(value)}
          options={themeOptions}
        />
        <ReduceMotionSwitch />
      </div>
    </SectionCard>
  );
}
