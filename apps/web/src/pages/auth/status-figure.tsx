import {
  CalendarCheck,
  CalendarClock,
  Lock,
  LockOpen,
  Mail,
  MailCheck,
  UserRoundCheck,
  UserRoundPlus,
  type LucideIcon,
} from 'lucide-react';
import * as m from 'motion/react-m';
import { spring } from '../../motion/tokens.ts';

// The small animations that confirm a step: on the sign-in screens, the contact form
// and the booking page. Each one swaps a
// "before" icon for an "after" icon inside a glowing circle with a ring that pulses outwards.
// Under reduced motion Motion keeps only the fade, and the ring stays still.

const FIGURES: Record<
  'envelope' | 'unlock' | 'calendar' | 'registered',
  { before: LucideIcon; after: LucideIcon }
> = {
  // An envelope that gets its tick: "the email is on its way".
  envelope: { before: Mail, after: MailCheck },
  // A padlock that opens: "the new password is saved".
  unlock: { before: Lock, after: LockOpen },
  // A calendar page that gets its tick: "the time is held for you".
  calendar: { before: CalendarClock, after: CalendarCheck },
  // A person who gets their tick: "the registration is in".
  registered: { before: UserRoundPlus, after: UserRoundCheck },
};

export function StatusFigure({ kind }: { kind: keyof typeof FIGURES }) {
  const { before: Before, after: After } = FIGURES[kind];

  return (
    <div aria-hidden="true" className="relative mx-auto grid size-24 place-items-center">
      <span className="absolute inset-2 animate-pulse-ring rounded-full border border-leaf" />
      <m.span
        initial={{ scale: 0.4, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={spring.soft}
        className="glass relative grid size-20 place-items-center rounded-full text-leaf-ink shadow-glow-leaf"
      >
        <m.span
          initial={{ opacity: 1, scale: 1, rotate: 0 }}
          animate={{ opacity: 0, scale: 0.6, rotate: -12 }}
          transition={{ delay: 0.55, duration: 0.25 }}
          className="absolute"
        >
          <Before className="size-9" strokeWidth={1.5} />
        </m.span>
        <m.span
          initial={{ opacity: 0, scale: 0.6, rotate: 12 }}
          animate={{ opacity: 1, scale: 1, rotate: 0 }}
          transition={{ delay: 0.7, ...spring.press }}
          className="absolute"
        >
          <After className="size-9" strokeWidth={1.5} />
        </m.span>
      </m.span>
    </div>
  );
}
