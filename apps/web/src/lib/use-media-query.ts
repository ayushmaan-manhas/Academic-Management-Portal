import { useSyncExternalStore } from 'react';

// Follows a CSS media query, and re-renders when its answer changes.
export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const list = window.matchMedia(query);
      list.addEventListener('change', onChange);
      return () => list.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
    () => false,
  );
}

// True on devices with a mouse or trackpad. Tilt, magnetic and spotlight effects
// are only for these; touch screens never get hover-only behaviour.
export function useFinePointer(): boolean {
  return useMediaQuery('(hover: hover) and (pointer: fine)');
}
