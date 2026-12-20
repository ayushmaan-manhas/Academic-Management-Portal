import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '../../../lib/cn.ts';
import { useFinePointer } from '../../../lib/use-media-query.ts';
import { useReducedMotion } from '../../../motion/motion-preference.tsx';

// three.js and the scene arrive in their own download, and only when asked for below.
const Constellation = lazy(() => import('../../../motion/three/constellation.tsx'));

interface NavigatorHints {
  deviceMemory?: number;
  connection?: { saveData?: boolean };
}

// Can this device run the 3D scene smoothly? When in doubt the answer is no, and the
// visitor gets the still picture, which looks complete on its own.
//
// The question is asked in two parts. This first part only reads what the browser
// already knows, so it costs nothing and is safe to ask while the page loads.
function looksCapable(): boolean {
  const hints = navigator as Navigator & NavigatorHints;
  // Someone who asked their browser to save data should not download a 3D library.
  if (hints.connection?.saveData) return false;
  // Weak phones: fewer than 4 processor cores, or (where the browser says) under 4 GB.
  if ((navigator.hardwareConcurrency || 2) < 4) return false;
  if (hints.deviceMemory !== undefined && hints.deviceMemory < 4) return false;
  return true;
}

// The second part really tries to start the graphics system (WebGL). That can take a
// noticeable fraction of a second, so it is asked only at the moment the 3D scene is
// about to be fetched, never during page load.
function hasWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

// If the 3D scene fails for any reason, the still picture simply stays.
class SceneBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

// The still picture: an atom drawn with dotted orbits. It is what everyone sees first,
// and all that reduced-motion visitors and weak devices ever see.
function HeroStill({ hidden }: { hidden: boolean }) {
  return (
    <svg
      viewBox="-200 -150 400 300"
      aria-hidden="true"
      className={cn(
        'absolute inset-0 size-full transition-opacity duration-700',
        hidden ? 'opacity-0' : 'opacity-100',
      )}
    >
      <g className="animate-orbit">
        {[0, 60, 120].map((turn) => (
          <ellipse
            key={turn}
            rx="165"
            ry="56"
            transform={`rotate(${turn})`}
            fill="none"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeDasharray="0.1 9"
            className="stroke-brand"
          />
        ))}
        {[
          [165, 0],
          [-82, 143],
          [-82, -143],
        ].map(([x, y]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r="6" className="fill-leaf-ink" />
        ))}
      </g>
      <circle r="34" className="fill-backdrop-violet" />
      <circle r="13" className="fill-brand" />
      <circle r="5" cx="-4" cy="-4" className="fill-aurora-to" />
    </svg>
  );
}

// The picture beside the Home headline: the live 3D constellation where the device can
// run it, and a still picture everywhere else.
export function HeroScene({ className }: { className?: string }) {
  const reduced = useReducedMotion();
  const finePointer = useFinePointer();
  const holder = useRef<HTMLDivElement>(null);
  const [wanted, setWanted] = useState(false);
  const [ready, setReady] = useState(false);
  const [onScreen, setOnScreen] = useState(true);

  // Decide when to fetch the 3D scene. Never straight away: the page's text and buttons
  // come first.
  useEffect(() => {
    if (reduced || !looksCapable()) return;

    const start = (): void => {
      if (hasWebGL()) setWanted(true);
    };

    if (finePointer) {
      // On a computer: as soon as the browser has a quiet moment.
      if ('requestIdleCallback' in window) {
        const id = window.requestIdleCallback(start, { timeout: 2500 });
        return () => window.cancelIdleCallback(id);
      }
      const timer = setTimeout(start, 1200);
      return () => clearTimeout(timer);
    }

    // On a phone: when the visitor first touches or scrolls the page. Parsing a 3D
    // library keeps a phone's processor busy for a moment, and that moment should not
    // be the one in which the page is first becoming usable.
    const events = ['pointerdown', 'touchstart', 'scroll', 'keydown'] as const;
    const onFirst = (): void => {
      events.forEach((name) => window.removeEventListener(name, onFirst));
      start();
    };
    events.forEach((name) => window.addEventListener(name, onFirst, { passive: true, once: true }));
    return () => events.forEach((name) => window.removeEventListener(name, onFirst));
  }, [reduced, finePointer]);

  // Stop drawing while the hero is scrolled away or the tab is in the background.
  useEffect(() => {
    const element = holder.current;
    if (!element) return;
    let visible = true;
    const update = (): void => setOnScreen(visible && document.visibilityState === 'visible');
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true;
      update();
    });
    observer.observe(element);
    document.addEventListener('visibilitychange', update);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, []);

  const show3D = wanted && !reduced;

  return (
    <div ref={holder} className={cn('relative', className)} data-scene={ready ? '3d' : 'still'}>
      <HeroStill hidden={show3D && ready} />
      {show3D ? (
        <SceneBoundary>
          <Suspense fallback={null}>
            <div
              className={cn(
                'absolute inset-0 transition-opacity duration-700',
                ready ? 'opacity-100' : 'opacity-0',
              )}
            >
              <Constellation
                count={finePointer ? 2200 : 1200}
                active={onScreen}
                onReady={() => setReady(true)}
              />
            </div>
          </Suspense>
        </SceneBoundary>
      ) : null}
    </div>
  );
}
