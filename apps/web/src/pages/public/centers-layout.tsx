import { useLayoutEffect } from 'react';
import { Outlet, useLocation } from 'react-router';
import { scrollToTop } from '../../motion/lenis-store.ts';

// Wraps "Find a center" and the branch page so the two can share an element.
//
// A "shared element" is one thing that appears on both pages, here a branch's name.
// Both pages give it the same `view-transition-name`. A link marked `viewTransition`
// then asks the browser to run a View Transition: it takes a picture of the old page,
// lets React draw the new one, and animates each named piece from where it was on
// screen to where it is now. So the name seems to travel from the card into the header.
//
// Three things make that work:
// - the outer page transition treats every /centers address as one page, so it does not
//   fade the old page out first (see `transitionKey` in motion/page-transition.tsx);
// - the scroll goes back to the top in a layout effect, so it is already there when the
//   browser takes its "after" picture;
// - this wrapper has its own name, so the rest of the page cross-fades underneath.
//
// A browser without View Transitions simply swaps the pages. Reduced motion turns the
// animation off in styles/theme.css.
export function CentersLayout() {
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    scrollToTop();
  }, [pathname]);

  return (
    <div style={{ viewTransitionName: 'centers-page' }}>
      <Outlet />
    </div>
  );
}
