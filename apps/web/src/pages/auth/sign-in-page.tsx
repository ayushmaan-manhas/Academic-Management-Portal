import { zodResolver } from '@hookform/resolvers/zod';
import { Clock, Hourglass, LogIn, ShieldOff, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router';
import { AUTH_ERROR_CODES, loginSchema, type LoginInput } from '@study-shack/shared';
import {
  Button,
  Checkbox,
  Input,
  Notice,
  PasswordInput,
  toast,
  type NoticeTone,
} from '../../components/ui/index.ts';
import { signIn } from '../../features/auth/auth-store.ts';
import { landingPath } from '../../features/auth/guards.tsx';
import { ApiError } from '../../lib/api-client.ts';
import { readStored, writeStored } from '../../lib/storage.ts';
import { AuthCard, authLinkClasses } from './auth-card.tsx';

const REMEMBER_KEY = 'study-shack:remembered-username';

interface Problem {
  tone: NoticeTone;
  title: string;
  message: string;
  icon?: LucideIcon;
  // Offer the reset link as the next step.
  offerReset?: boolean;
}

// Each reason an account cannot sign in gets its own plain explanation and next step.
function describeProblem(error: unknown): Problem {
  if (!(error instanceof ApiError)) {
    return { tone: 'danger', title: 'Something went wrong', message: 'Please try again.' };
  }
  switch (error.code) {
    case AUTH_ERROR_CODES.invalidCredentials:
      return {
        tone: 'danger',
        title: 'Wrong username or password',
        message: 'Check both and try again. Passwords notice capital letters.',
        offerReset: true,
      };
    case AUTH_ERROR_CODES.locked:
      return {
        tone: 'warning',
        title: 'Account locked for a short while',
        message: error.message,
        icon: Clock,
        offerReset: true,
      };
    case AUTH_ERROR_CODES.pending:
      return {
        tone: 'info',
        title: 'Waiting for approval',
        message:
          'The academy has not approved this registration yet. You will get an email as soon as it is approved, and can sign in then.',
        icon: Hourglass,
      };
    case AUTH_ERROR_CODES.rejected:
      return {
        tone: 'warning',
        title: 'Registration not approved',
        message: 'Please contact the academy to find out why, or to register again.',
        icon: ShieldOff,
      };
    case AUTH_ERROR_CODES.disabled:
      return {
        tone: 'warning',
        title: 'This account is turned off',
        message: 'Your records are safe. Please contact the academy to turn it back on.',
        icon: ShieldOff,
      };
    default:
      return { tone: 'danger', title: 'Could not sign in', message: error.message };
  }
}

export function SignInPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const remembered = readStored(REMEMBER_KEY) ?? '';
  const [remember, setRemember] = useState(remembered !== '');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [shakeKey, setShakeKey] = useState(0);

  const {
    register,
    handleSubmit,
    setFocus,
    resetField,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: remembered, password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setProblem(null);
    try {
      const user = await signIn(values);
      writeStored(REMEMBER_KEY, remember ? values.username : null);
      toast.success(`Welcome back, ${user.name.split(' ')[0] ?? user.name}`);
      const from = (location.state as { from?: unknown } | null)?.from;
      void navigate(landingPath(user.role, from), { replace: true });
    } catch (error) {
      setProblem(describeProblem(error));
      setShakeKey((key) => key + 1);
      resetField('password');
      setFocus('password');
    }
  });

  return (
    <AuthCard
      title="Sign in"
      description="Students and parents share one login. Use the username you registered with."
      shakeKey={shakeKey}
      footer={
        <>
          New to the academy?{' '}
          <Link to="/register" className={authLinkClasses}>
            Register as a student
          </Link>
        </>
      }
    >
      <form onSubmit={(event) => void onSubmit(event)} noValidate className="grid gap-4">
        {problem ? (
          <Notice
            tone={problem.tone}
            title={problem.title}
            {...(problem.icon ? { icon: problem.icon } : {})}
            action={
              problem.offerReset ? (
                <Link to="/forgot-password" className={authLinkClasses}>
                  Reset your password
                </Link>
              ) : undefined
            }
          >
            {problem.message}
          </Notice>
        ) : null}

        <Input
          label="Username"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoFocus={remembered === ''}
          error={errors.username?.message}
          {...register('username')}
        />
        <PasswordInput
          label="Password"
          autoComplete="current-password"
          autoFocus={remembered !== ''}
          error={errors.password?.message}
          {...register('password')}
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <Checkbox
            label="Remember my username"
            checked={remember}
            onChange={(event) => setRemember(event.currentTarget.checked)}
          />
          <Link to="/forgot-password" className={`text-sm ${authLinkClasses}`}>
            Forgot password?
          </Link>
        </div>

        <Button
          type="submit"
          size="lg"
          fullWidth
          loading={isSubmitting}
          leftIcon={<LogIn aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          {isSubmitting ? 'Signing in' : 'Sign in'}
        </Button>
      </form>
    </AuthCard>
  );
}
