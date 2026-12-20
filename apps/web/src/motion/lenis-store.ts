import type Lenis from 'lenis';

// Holds the active Lenis instance, so code outside the lazy smooth-scroll chunk
// (for example "scroll to top on navigation") can reach it without importing Lenis.
let active: Lenis | null = null;

export function setActiveLenis(lenis: Lenis | null): void {
  active = lenis;
}

// Scrolls the page to the top at once, through Lenis when it is running.
export function scrollToTop(): void {
  if (active) {
    active.scrollTo(0, { immediate: true });
  } else {
    window.scrollTo(0, 0);
  }
}
