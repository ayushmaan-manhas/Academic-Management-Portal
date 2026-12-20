import { LoaderCircle } from 'lucide-react';
import type { HTMLMotionProps } from 'motion/react';
import * as m from 'motion/react-m';
import type { ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { cn } from '../../lib/cn.ts';
import { Magnetic } from '../../motion/magnetic.tsx';
import { spring } from '../../motion/tokens.ts';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

// The glow is an ::after layer whose opacity fades in, so nothing but opacity animates.
const base =
  'relative inline-flex shrink-0 select-none items-center justify-center gap-2 rounded-control font-medium whitespace-nowrap ' +
  'transition-[background-color,border-color,color,opacity,scale] duration-150 ' +
  'after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:opacity-0 after:transition-opacity after:duration-200 ' +
  'hover:after:opacity-100 focus-visible:after:opacity-100 ' +
  'disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50';

const variants: Record<ButtonVariant, string> = {
  primary: 'bg-leaf text-on-leaf after:shadow-glow-leaf',
  secondary: 'glass text-ink hover:border-brand/60 after:shadow-glow',
  ghost: 'text-ink hover:bg-brand/12',
  danger: 'bg-danger text-surface-base',
};

const sizes: Record<ButtonSize, string> = {
  sm: 'h-9 px-3.5 text-sm',
  md: 'h-11 px-5 text-sm',
  lg: 'h-13 px-7 text-base',
};

interface ButtonStyleOptions {
  variant?: ButtonVariant | undefined;
  size?: ButtonSize | undefined;
  fullWidth?: boolean | undefined;
  className?: string | undefined;
}

export function buttonClasses({
  variant = 'primary',
  size = 'md',
  fullWidth = false,
  className,
}: ButtonStyleOptions = {}): string {
  return cn(base, variants[variant], sizes[size], fullWidth && 'w-full', className);
}

interface ButtonProps extends Omit<HTMLMotionProps<'button'>, 'children'> {
  children: ReactNode;
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  // Shows a spinner and blocks clicks while work is in progress.
  loading?: boolean;
  // Pulls the button towards the pointer. For the main call to action on public pages.
  magnetic?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

export function Button({
  children,
  variant,
  size,
  fullWidth,
  loading = false,
  magnetic = false,
  leftIcon,
  rightIcon,
  className,
  disabled,
  ...rest
}: ButtonProps) {
  const button = (
    <m.button
      type="button"
      // The press "spring": the button shrinks a little and bounces back.
      whileTap={{ scale: 0.96 }}
      transition={spring.press}
      className={buttonClasses({ variant, size, fullWidth, className })}
      disabled={disabled === true || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <LoaderCircle aria-hidden="true" className="size-4 animate-spin" strokeWidth={2} />
      ) : (
        leftIcon
      )}
      <span>{children}</span>
      {rightIcon}
    </m.button>
  );

  return magnetic ? (
    <Magnetic className={fullWidth ? 'w-full' : undefined}>{button}</Magnetic>
  ) : (
    button
  );
}

interface ButtonLinkProps extends LinkProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  fullWidth?: boolean;
  magnetic?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

// A link that looks like a button. Use it for navigation; use Button for actions.
export function ButtonLink({
  children,
  variant,
  size,
  fullWidth,
  magnetic = false,
  leftIcon,
  rightIcon,
  className,
  ...rest
}: ButtonLinkProps) {
  const link = (
    <Link
      className={buttonClasses({
        variant,
        size,
        fullWidth,
        className: cn('active:scale-[0.97]', className),
      })}
      {...rest}
    >
      {leftIcon}
      <span>{children}</span>
      {rightIcon}
    </Link>
  );

  return magnetic ? <Magnetic className={fullWidth ? 'w-full' : undefined}>{link}</Magnetic> : link;
}
