import { cn } from '../../lib/cn.ts';

interface DotMapBranch {
  id: string;
  address: { city: string };
  location: { lat: number; lng: number };
}

interface DotMapProps {
  branches: ReadonlyArray<DotMapBranch>;
  className?: string;
}

const WIDTH = 400;
const HEIGHT = 260;
const PAD = 46;
// City names nearer to each other than this, in picture units, would print on top of
// one another. A name is about 90 units wide and a line of text 16 high.
const LABEL_WIDTH = 96;
const LINE = 16;

interface CityLabel {
  name: string;
  x: number;
  y: number;
}

// Decides where each city's name goes. A city on its own gets its name just above its
// highest dot. Cities that sit close together on the picture (branches in neighbouring
// towns, once a far-away branch makes the map zoom out) share one spot, with their
// names stacked in a column so that every one stays readable.
function placeLabels(dots: ReadonlyArray<{ city: string; x: number; y: number }>): CityLabel[] {
  const cities = new Map<string, { x: number; top: number; bottom: number; count: number }>();
  for (const dot of dots) {
    const city = cities.get(dot.city);
    if (city) {
      city.x += dot.x;
      city.top = Math.min(city.top, dot.y);
      city.bottom = Math.max(city.bottom, dot.y);
      city.count += 1;
    } else {
      cities.set(dot.city, { x: dot.x, top: dot.y, bottom: dot.y, count: 1 });
    }
  }

  const groups: Array<{ names: string[]; x: number; top: number; bottom: number }> = [];
  for (const [name, city] of cities) {
    const x = city.x / city.count;
    const near = groups.find(
      (group) =>
        Math.abs(group.x - x) < LABEL_WIDTH &&
        city.top < group.bottom + LINE * 2 &&
        city.bottom > group.top - LINE * 2,
    );
    if (near) {
      near.x = (near.x * near.names.length + x) / (near.names.length + 1);
      near.top = Math.min(near.top, city.top);
      near.bottom = Math.max(near.bottom, city.bottom);
      near.names.push(name);
    } else {
      groups.push({ names: [name], x, top: city.top, bottom: city.bottom });
    }
  }

  return groups.flatMap((group) => {
    const x = Math.max(48, Math.min(WIDTH - 48, group.x));
    const lines = group.names.length;
    // Above the dots when there is room, otherwise below them.
    const firstLineAbove = group.top - LINE - (lines - 1) * LINE;
    const firstLine = firstLineAbove >= LINE ? firstLineAbove : group.bottom + LINE + 8;
    return group.names.map((name, index) => ({ name, x, y: firstLine + index * LINE }));
  });
}

// A light picture of where the branches are: one dot per branch, with the city names.
//
// It is plain SVG drawn from the branches' coordinates, with no map tiles and no map
// library, so it costs almost nothing. The real, interactive map is on "Find a center".
// It is decoration (hidden from screen readers): put a text list of the cities beside it.
export function DotMap({ branches, className }: DotMapProps) {
  if (branches.length === 0) return null;

  const lats = branches.map((branch) => branch.location.lat);
  const lngs = branches.map((branch) => branch.location.lng);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  // One degree of longitude is narrower than one of latitude, more so away from the
  // equator. Scaling by cos(latitude) keeps the picture's proportions true.
  const squash = Math.cos((midLat * Math.PI) / 180);
  const xs = lngs.map((lng) => lng * squash);
  const minX = Math.min(...xs);
  const minY = Math.min(...lats);
  const spanX = Math.max(...xs) - minX || 0.01;
  const spanY = Math.max(...lats) - minY || 0.01;
  const scale = Math.min((WIDTH - PAD * 2) / spanX, (HEIGHT - PAD * 2) / spanY);
  const offsetX = (WIDTH - spanX * scale) / 2;
  const offsetY = (HEIGHT - spanY * scale) / 2;

  const dots = branches.map((branch, index) => ({
    id: branch.id,
    city: branch.address.city,
    x: offsetX + ((xs[index] as number) - minX) * scale,
    // North is up, and SVG's y grows downwards.
    y: HEIGHT - offsetY - (branch.location.lat - minY) * scale,
  }));

  const labels = placeLabels(dots);

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true" className={cn('w-full', className)}>
      <defs>
        <pattern id="dot-map-grid" width="20" height="20" patternUnits="userSpaceOnUse">
          <circle cx="1.5" cy="1.5" r="1.5" className="fill-line" />
        </pattern>
      </defs>
      <rect width={WIDTH} height={HEIGHT} fill="url(#dot-map-grid)" />

      {dots.map((dot, index) => (
        <g key={dot.id} transform={`translate(${dot.x} ${dot.y})`}>
          <circle
            r="9"
            style={{ animationDelay: `${(index % 5) * 380}ms` }}
            className="animate-pulse-ring fill-brand/50"
          />
          <circle r="5.5" className="fill-brand stroke-surface-base" strokeWidth="1.5" />
        </g>
      ))}

      {labels.map((label) => (
        <text
          key={label.name}
          x={label.x}
          y={label.y}
          textAnchor="middle"
          className="fill-ink font-display text-[13px] font-medium"
        >
          {label.name}
        </text>
      ))}
    </svg>
  );
}
