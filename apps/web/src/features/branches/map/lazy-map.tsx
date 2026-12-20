import { MapPinOff } from 'lucide-react';
import {
  Component,
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from 'react';
import { EmptyState, Skeleton } from '../../../components/ui/index.ts';
import { cn } from '../../../lib/cn.ts';
import type { BranchMapProps } from './branch-map.tsx';
import { MapPreview } from './map-preview.tsx';
import type { PinPickerMapProps } from './pin-picker-map.tsx';

// The maps load on demand. MapLibre is by far the largest library on the site, so it
// arrives only on a page that shows a map, and only after the rest of the page is up.
const BranchMap = lazy(() => import('./branch-map.tsx'));
const PinPickerMap = lazy(() => import('./pin-picker-map.tsx'));

// How close to the screen a map must be before it may start, in pixels.
const NEAR_SCREEN = 300;
// The longest a map waits for a quiet moment once it may start, in milliseconds.
const LONGEST_WAIT = 3000;
// What counts as the visitor doing something. The first of these starts the map.
const SIGNS_OF_LIFE = ['pointerdown', 'pointermove', 'touchstart', 'keydown', 'wheel', 'scroll'];

// Catches a map that fails to start (no WebGL, or the map code did not download) and
// shows a designed message instead of a broken page. The list beside the map still works.
class MapBoundary extends Component<
  { children: ReactNode; className?: string | undefined },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className={cn('glass grid place-items-center rounded-card p-6', this.props.className)}>
        <EmptyState
          icon={MapPinOff}
          title="The map could not load"
          description="Your browser may have 3D graphics turned off. Every branch is still listed on this page."
        />
      </div>
    );
  }
}

function MapSkeleton({ className }: { className?: string | undefined }) {
  return (
    <div role="status" aria-busy="true" className={cn('relative', className)}>
      <span className="sr-only">Loading the map</span>
      <Skeleton className="absolute inset-0 size-full rounded-card" />
    </div>
  );
}

// Runs the task once the page has finished loading and the browser has a quiet moment.
// Returns a function that calls it off.
function whenPageIsQuiet(task: () => void): () => void {
  let idleId: number | undefined;
  let timerId: number | undefined;

  const wait = (): void => {
    // Safari had no requestIdleCallback for a long time; a short timer stands in for it.
    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(task, { timeout: LONGEST_WAIT });
    } else {
      timerId = window.setTimeout(task, 200);
    }
  };

  if (document.readyState === 'complete') wait();
  else window.addEventListener('load', wait, { once: true });

  return () => {
    window.removeEventListener('load', wait);
    if (idleId !== undefined) window.cancelIdleCallback(idleId);
    if (timerId !== undefined) window.clearTimeout(timerId);
  };
}

// True once the visitor has done anything at all on the site: a touch, a scroll, a key
// or a mouse move. A click on an earlier page counts (the browser remembers it), so
// someone who came here through a link already has.
function useVisitorIsActive(): boolean {
  const [active, setActive] = useState(() => navigator.userActivation?.hasBeenActive ?? false);

  useEffect(() => {
    if (active) return;
    const noticed = (): void => setActive(true);
    for (const sign of SIGNS_OF_LIFE) {
      window.addEventListener(sign, noticed, { once: true, passive: true });
    }
    return () => {
      for (const sign of SIGNS_OF_LIFE) window.removeEventListener(sign, noticed);
    };
  }, [active]);

  return active;
}

interface MapStart {
  // Goes on the preview, to see when it nears the screen.
  holder: Ref<HTMLDivElement>;
  ready: boolean;
  // True when the visitor pressed the preview's button; the map then takes the focus.
  asked: boolean;
  open: () => void;
}

// Says when a map may start: it is on the screen or close to it, the page around it has
// finished loading, and the visitor has done something. Pressing the preview's button
// starts it at once.
//
// Starting a map is the costliest thing a public page does: it downloads the largest
// library on the site, creates a WebGL context and builds every shader in its first
// frame, which holds a phone up for half a second. So the page's own text and list come
// first, and the map never competes with them while the page loads.
function useMapMayStart(): MapStart {
  const holder = useRef<HTMLDivElement>(null);
  const active = useVisitorIsActive();
  const [near, setNear] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const [asked, setAsked] = useState(false);

  useEffect(() => {
    const element = holder.current;
    if (near || !element) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: `${NEAR_SCREEN}px 0px` },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [near]);

  useEffect(() => {
    if (!near || !active || quiet) return;
    return whenPageIsQuiet(() => setQuiet(true));
  }, [near, active, quiet]);

  const open = useCallback(() => setAsked(true), []);

  return { holder, ready: asked || (near && active && quiet), asked, open };
}

// The map on a public page. It shows a light preview until it may start (see above).
export function LazyBranchMap(props: BranchMapProps) {
  const { holder, ready, asked, open } = useMapMayStart();

  if (!ready) {
    return (
      <MapPreview
        ref={holder}
        branches={props.branches}
        label={props.label}
        className={props.className}
        onOpen={open}
      />
    );
  }
  return (
    <MapBoundary className={props.className}>
      <Suspense fallback={<MapSkeleton className={props.className} />}>
        <BranchMap {...props} focusOnLoad={asked} />
      </Suspense>
    </MapBoundary>
  );
}

// The map in the admin's branch form. The admin opens that form to place a pin, so
// this one starts at once.
export function LazyPinPickerMap(props: PinPickerMapProps) {
  return (
    <MapBoundary className={props.className}>
      <Suspense fallback={<MapSkeleton className={props.className} />}>
        <PinPickerMap {...props} />
      </Suspense>
    </MapBoundary>
  );
}
