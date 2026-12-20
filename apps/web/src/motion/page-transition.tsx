import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { useLocation, useMatches, useOutlet } from 'react-router';
import { duration, ease } from './tokens.ts';

// A route can set `handle: { transitionKey: 'name' }`. Routes that share a key count as
// one page here, so moving between them does not play the page transition. They animate
// the change themselves, e.g. with a shared element (see pages/public/centers-layout.tsx).
interface TransitionHandle {
  transitionKey?: string;
}

// Cross-fades and slides between routes. Use it in a layout where <Outlet /> would go.
// AnimatePresence keeps the old page on screen until its exit animation ends.
export function PageTransition() {
  const location = useLocation();
  const matches = useMatches();
  // useOutlet gives the matched child route as an element, so the leaving page
  // keeps showing its own content while it animates out.
  const outlet = useOutlet();

  const shared = matches
    .map((match) => (match.handle as TransitionHandle | undefined)?.transitionKey)
    .find((key) => key !== undefined);

  return (
    <AnimatePresence mode="wait" initial={false}>
      <m.div
        key={shared ?? location.pathname}
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: -10 }}
        transition={{ duration: duration.slow, ease: ease.outExpo }}
      >
        {outlet}
      </m.div>
    </AnimatePresence>
  );
}
