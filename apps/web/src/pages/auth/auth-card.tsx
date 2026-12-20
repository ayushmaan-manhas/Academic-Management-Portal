import { useEffect, useRef, type ReactNode } from 'react';

interface AuthCardProps {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  // Links under the card, such as "Back to sign in".
  footer?: ReactNode;
  // Plays the short sideways shake each time this number changes. 0 means no shake.
  shakeKey?: number;
}

// The glass panel each sign-in screen sits in.
export function AuthCard({ title, description, children, footer, shakeKey }: AuthCardProps) {
  const card = useRef<HTMLDivElement>(null);

  // Play the shake for each new failure. The card must not be remounted to do this: that
  // would remount the form inside it, and the field with autoFocus would take the focus
  // back from the password field. Instead the class is taken off and put back on. Reading
  // offsetWidth in between makes the browser apply the removal first, so the animation
  // starts again from the beginning.
  useEffect(() => {
    const element = card.current;
    if (!element || !shakeKey) return;
    element.classList.remove('animate-shake');
    void element.offsetWidth;
    element.classList.add('animate-shake');
  }, [shakeKey]);

  return (
    <div>
      <div ref={card} className="glass-strong rounded-card p-6 shadow-lift sm:p-8">
        <h1 className="font-display text-heading font-semibold text-ink">{title}</h1>
        {description ? (
          <p className="mt-2 text-sm leading-6 text-ink-muted">{description}</p>
        ) : null}
        <div className="mt-6">{children}</div>
      </div>
      {footer ? <div className="mt-5 text-center text-sm text-ink-muted">{footer}</div> : null}
    </div>
  );
}

export const authLinkClasses =
  'rounded-sm font-medium text-brand underline-offset-4 hover:underline';
