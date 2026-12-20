import { passwordStrength, PASSWORD_MIN } from '@study-shack/shared';
import { cn } from '../../lib/cn.ts';

const LEVELS = [
  { label: 'Too short', bar: 'bg-danger', text: 'text-danger' },
  { label: 'Weak', bar: 'bg-danger', text: 'text-danger' },
  { label: 'Fair', bar: 'bg-warning', text: 'text-warning' },
  { label: 'Good', bar: 'bg-info', text: 'text-info' },
  { label: 'Strong', bar: 'bg-success', text: 'text-success' },
] as const;

// Four bars that fill as the password gets stronger, with the level in words
// (never colour alone). It guides; only the minimum length is a rule.
export function PasswordStrength({ password }: { password: string }) {
  const empty = password.length === 0;
  const tooShort = password.length < PASSWORD_MIN;
  // 0 is "too short"; 1 to 4 are weak to strong.
  const levelIndex = tooShort ? 0 : Math.max(passwordStrength(password), 1);
  const level = LEVELS[levelIndex] ?? LEVELS[0];
  const filledBars = empty ? 0 : Math.max(levelIndex, 1);

  return (
    <div className="mt-2">
      <div aria-hidden="true" className="grid grid-cols-4 gap-1.5">
        {[1, 2, 3, 4].map((step) => (
          <span key={step} className="h-1.5 overflow-hidden rounded-full bg-line">
            <span
              className={cn(
                'block h-full origin-left rounded-full transition-[scale] duration-300 ease-out-expo',
                level.bar,
                step <= filledBars ? 'scale-x-100' : 'scale-x-0',
              )}
            />
          </span>
        ))}
      </div>
      <p role="status" className="mt-1.5 min-h-5 text-sm text-ink-muted">
        {empty ? (
          `Use at least ${PASSWORD_MIN} characters. A short sentence works well.`
        ) : (
          <>
            Password strength: <span className={cn('font-medium', level.text)}>{level.label}</span>
          </>
        )}
      </p>
    </div>
  );
}
