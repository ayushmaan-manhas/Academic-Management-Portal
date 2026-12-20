import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { KeyRound, TimerOff } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useNavigate, useParams } from 'react-router';
import { z } from 'zod';
import { AUTH_ERROR_CODES, newPasswordSchema } from '@study-shack/shared';
import {
  Button,
  ButtonLink,
  EmptyState,
  Notice,
  PasswordInput,
  Skeleton,
  SkeletonGroup,
} from '../../components/ui/index.ts';
import { PasswordStrength } from '../../components/ui/password-strength.tsx';
import { ApiError, apiGet, apiPost } from '../../lib/api-client.ts';
import { AuthCard } from './auth-card.tsx';
import { StatusFigure } from './status-figure.tsx';

const formSchema = z
  .object({
    password: newPasswordSchema,
    confirm: z.string().min(1, 'Type the password again.'),
  })
  .refine((value) => value.password === value.confirm, {
    path: ['confirm'],
    message: 'The two passwords do not match.',
  });
type FormValues = z.infer<typeof formSchema>;

const REDIRECT_SECONDS = 4;

function isDeadLink(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.code === AUTH_ERROR_CODES.resetLinkInvalid || error.status === 400)
  );
}

export function ResetPasswordPage() {
  const { token = '' } = useParams();
  const navigate = useNavigate();
  const [done, setDone] = useState(false);
  const [linkDied, setLinkDied] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Check the link before showing the form, so nobody types a new password into a dead one.
  const check = useQuery({
    queryKey: ['reset-link', token],
    queryFn: ({ signal }) => apiGet<{ valid: boolean }>(`/auth/reset-password/${token}`, signal),
    retry: false,
    staleTime: Infinity,
  });

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { password: '', confirm: '' },
  });
  const password = useWatch({ control, name: 'password' });

  // After saving, go to the sign-in page by itself.
  useEffect(() => {
    if (!done) return;
    const timer = window.setTimeout(() => {
      void navigate('/sign-in', { replace: true });
    }, REDIRECT_SECONDS * 1000);
    return () => window.clearTimeout(timer);
  }, [done, navigate]);

  const onSubmit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      await apiPost('/auth/reset-password', { token, password: values.password }, { auth: false });
      setDone(true);
    } catch (error) {
      if (isDeadLink(error)) {
        setLinkDied(true);
      } else {
        setProblem(
          error instanceof ApiError ? error.message : 'Something went wrong. Please try again.',
        );
      }
    }
  });

  if (done) {
    return (
      <AuthCard title="Password saved">
        <StatusFigure kind="unlock" />
        <p role="status" className="mt-6 text-center text-sm leading-6 text-ink-muted">
          Your new password is ready, and every device that was signed in has been signed out.
          Taking you to the sign-in page.
        </p>
        <div className="mt-6">
          <ButtonLink to="/sign-in" replace size="lg" fullWidth>
            Sign in now
          </ButtonLink>
        </div>
      </AuthCard>
    );
  }

  if (check.isPending) {
    return (
      <AuthCard title="Choose a new password">
        <SkeletonGroup label="Checking your reset link" className="grid gap-4">
          <Skeleton className="h-14 w-full rounded-control" />
          <Skeleton className="h-14 w-full rounded-control" />
          <Skeleton className="h-13 w-full rounded-control" />
        </SkeletonGroup>
      </AuthCard>
    );
  }

  if (linkDied || (check.isError && isDeadLink(check.error))) {
    return (
      <div className="glass-strong rounded-card shadow-lift">
        <EmptyState
          headingLevel={1}
          icon={TimerOff}
          title="This link no longer works"
          description="Reset links work once and last 30 minutes. Ask for a new one and use it straight away."
          action={
            <ButtonLink to="/forgot-password" size="lg">
              Send a new link
            </ButtonLink>
          }
        />
      </div>
    );
  }

  if (check.isError) {
    return (
      <div className="glass-strong rounded-card shadow-lift">
        <EmptyState
          headingLevel={1}
          tone="danger"
          title="Couldn't check your link"
          description={check.error.message}
          action={
            <Button variant="secondary" onClick={() => void check.refetch()}>
              Try again
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <AuthCard
      title="Choose a new password"
      description="Pick one you have not used here before. You will sign in with it on every device."
    >
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="grid gap-4">
        {problem ? <Notice tone="danger">{problem}</Notice> : null}
        <div>
          <PasswordInput
            label="New password"
            autoComplete="new-password"
            autoFocus
            error={errors.password?.message}
            {...register('password')}
          />
          <PasswordStrength password={password} />
        </div>
        <PasswordInput
          label="New password again"
          autoComplete="new-password"
          error={errors.confirm?.message}
          {...register('confirm')}
        />
        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={isSubmitting}
          leftIcon={<KeyRound aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          {isSubmitting ? 'Saving' : 'Save new password'}
        </Button>
      </form>
    </AuthCard>
  );
}
