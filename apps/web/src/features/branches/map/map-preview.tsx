import { MapPinned } from 'lucide-react';
import type { Ref } from 'react';
import { Button } from '../../../components/ui/index.ts';
import { cn } from '../../../lib/cn.ts';
import type { LatLng } from './map-style.ts';

interface MapPreviewProps {
  branches: ReadonlyArray<{ id: string; location: LatLng }>;
  // What the map will show, for screen readers.
  label: string;
  // Starts the live map.
  onOpen: () => void;
  className?: string | undefined;
  ref?: Ref<HTMLDivElement>;
}

// How far from the edges the outermost dots sit, as a share of the panel.
const EDGE = 0.18;

// Where each branch goes on the panel, from 0 to 1 across and down. The dots keep the
// branches' positions relative to one another: north is up and east is right.
function placeDots(
  branches: MapPreviewProps['branches'],
): Array<{ id: string; x: number; y: number }> {
  if (branches.length === 0) return [];
  const lats = branches.map((branch) => branch.location.lat);
  const lngs = branches.map((branch) => branch.location.lng);
  const south = Math.min(...lats);
  const west = Math.min(...lngs);
  const latSpan = Math.max(...lats) - south;
  const lngSpan = Math.max(...lngs) - west;
  const inside = 1 - EDGE * 2;

  return branches.map((branch) => ({
    id: branch.id,
    // A single branch, or branches in one line, sit in the middle.
    x: lngSpan === 0 ? 0.5 : EDGE + ((branch.location.lng - west) / lngSpan) * inside,
    y: latSpan === 0 ? 0.5 : EDGE + (1 - (branch.location.lat - south) / latSpan) * inside,
  }));
}

// What stands in for the map until it starts: the branches as dots, and a button.
//
// The live map is the heaviest thing on the site (its code, its tiles, and a WebGL
// context whose first frame holds a phone up for half a second). So it does not start
// while the page loads. It starts by itself the moment the visitor does anything, a
// touch, a scroll, a key or a mouse move, and the button is there for anyone who wants
// it sooner. Someone who only reads the page and leaves never downloads it at all.
export function MapPreview({ branches, label, onOpen, className, ref }: MapPreviewProps) {
  const dots = placeDots(branches);

  return (
    <div
      ref={ref}
      role="region"
      aria-label={label}
      className={cn(
        'glass relative isolate grid place-items-center overflow-hidden rounded-card',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="absolute inset-0 -z-10 bg-[radial-gradient(closest-side,var(--color-backdrop-violet),transparent)]"
      />
      <div aria-hidden="true" className="absolute inset-0 -z-10">
        {dots.map((dot) => (
          <span
            key={dot.id}
            data-testid="map-preview-dot"
            className="absolute size-3 -translate-1/2 rounded-full bg-brand ring-4 ring-brand/25"
            style={{ left: `${dot.x * 100}%`, top: `${dot.y * 100}%` }}
          />
        ))}
      </div>

      <Button
        variant="secondary"
        onClick={onOpen}
        leftIcon={<MapPinned aria-hidden="true" className="size-5" strokeWidth={1.5} />}
      >
        Open the map
      </Button>
    </div>
  );
}
