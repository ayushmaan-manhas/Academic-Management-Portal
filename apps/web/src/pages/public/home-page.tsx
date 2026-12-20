import { lazy, Suspense, useEffect } from 'react';
import { useLocation } from 'react-router';
import { Hero } from './home/hero.tsx';

const HomeSections = lazy(() => import('./home/home-sections.tsx'));

// The Home page. The hero is part of the site's first download, so the headline and the
// search box appear at once. Everything below it arrives a moment later, in its own
// download. The space it will fill is held open, so nothing jumps when it lands.
export function HomePage() {
  const { hash } = useLocation();

  // A link such as "/#faq" points into the lazy part of the page, which is not there
  // when the browser first looks for it. Scroll to it once it exists.
  useEffect(() => {
    if (!hash) return;
    const id = hash.slice(1);
    let tries = 0;
    const timer = setInterval(() => {
      tries += 1;
      const target = document.getElementById(id);
      if (target) {
        target.scrollIntoView({ block: 'start' });
        clearInterval(timer);
      } else if (tries > 30) {
        clearInterval(timer);
      }
    }, 100);
    return () => clearInterval(timer);
  }, [hash]);

  return (
    <>
      <Hero />
      <Suspense fallback={<div aria-hidden="true" className="min-h-[200vh]" />}>
        <HomeSections />
      </Suspense>
    </>
  );
}
