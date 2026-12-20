import { useEffect } from 'react';
import { useLocation } from 'react-router';
import { scrollToTop } from '../../../motion/lenis-store.ts';
import { PageTransition } from '../../../motion/page-transition.tsx';
import { SmoothScroll } from '../../../motion/smooth-scroll.tsx';
import { AuroraBackdrop } from '../aurora-backdrop.tsx';
import { PublicFooter } from './public-footer.tsx';
import { PublicHeader } from './public-header.tsx';

// The frame around every public page: aurora backdrop, smooth scrolling, the
// floating header, animated page changes, and the footer.
export function PublicLayout() {
  const { pathname } = useLocation();

  // A new page starts at the top.
  useEffect(() => {
    scrollToTop();
  }, [pathname]);

  return (
    <div className="relative isolate flex min-h-dvh flex-col">
      <AuroraBackdrop />
      <SmoothScroll />
      <a
        href="#main"
        className="sr-only rounded-full bg-leaf px-5 py-3 text-sm font-medium text-on-leaf focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50"
      >
        Skip to content
      </a>
      <PublicHeader />
      <main id="main" tabIndex={-1} className="flex-1 pt-28 outline-none">
        <PageTransition />
      </main>
      <PublicFooter />
    </div>
  );
}
