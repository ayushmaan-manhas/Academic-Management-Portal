import { zodResolver } from '@hookform/resolvers/zod';
import { ArrowLeft, Send } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router';
import {
  forgotPasswordSchema,
  RESET_LINK_MINUTES,
  type ForgotPasswordInput,
} from '@study-shack/shared';
import { Button, ButtonLink, Input, Notice } from '../../components/ui/index.ts';
import { ApiError, apiPost } from '../../lib/api-client.ts';
import { AuthCard, authLinkClasses } from './auth-card.tsx';
import { StatusFigure } from './status-figure.tsx';

export function ForgotPasswordPage() {
  const [sentFor, setSentFor] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { username: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      await apiPost('/auth/forgot-password', values, { auth: false });
      setSentFor(values.username);
    } catch (error) {
      setProblem(
        error instanceof ApiError ? error.message : 'Something went wrong. Please try again.',
      );
    }
  });

  if (sentFor !== null) {
    return (
      <AuthCard title="Check your email">
        <StatusFigure kind="envelope" />
        <div role="status" className="mt-6 grid gap-3 text-center text-sm leading-6 text-ink-muted">
          <p>
            If <span className="font-medium text-ink">{sentFor}</span> is a Study Shack username, a
            reset link is on its way to the student&apos;s email, or the parent&apos;s if the
            student has none.
          </p>
          <p>
            The link works once and stops working after {RESET_LINK_MINUTES} minutes. If nothing
            arrives, look in the spam folder, then ask the academy to check the email on the
            account.
          </p>
        </div>
        <div className="mt-6 grid gap-3">
          <ButtonLink to="/sign-in" size="lg" fullWidth>
            Back to sign in
          </ButtonLink>
          <Button variant="ghost" fullWidth onClick={() => setSentFor(null)}>
            Try a different username
          </Button>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Forgot your password?"
      description="Enter your username and we will email a link to choose a new password."
      footer={
        <Link to="/sign-in" className={`inline-flex items-center gap-1.5 ${authLinkClasses}`}>
          <ArrowLeft aria-hidden="true" className="size-4" strokeWidth={1.5} />
          Back to sign in
        </Link>
      }
    >
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="grid gap-4">
        {problem ? <Notice tone="danger">{problem}</Notice> : null}
        <Input
          label="Username"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus
          error={errors.username?.message}
          hint="The username you sign in with, not your email address."
          {...register('username')}
        />
        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={isSubmitting}
          leftIcon={<Send aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          {isSubmitting ? 'Sending' : 'Email me a reset link'}
        </Button>
      </form>
    </AuthCard>
  );
}
