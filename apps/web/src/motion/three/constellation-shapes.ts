// The shapes the hero's particles form: π, an atom, a DNA helix, ∑ and an open book.
//
// Each function returns `count` points as a flat list [x0, y0, z0, x1, y1, z1, ...],
// which is the layout WebGL wants. The shapes fit a box of about 3.2 by 2.4 units
// centred on the origin. Nothing here needs three.js, so it can be tested on its own.

type Point = readonly [number, number, number];

// A small seeded random-number generator ("mulberry32"). The same seed always gives the
// same numbers, so a shape looks the same on every visit and tests can rely on it.
export function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class Cloud {
  readonly points: Float32Array;
  private used = 0;

  constructor(
    readonly count: number,
    readonly random: () => number,
  ) {
    this.points = new Float32Array(count * 3);
  }

  get remaining(): number {
    return this.count - this.used;
  }

  // Adds one point, nudged a little so lines look like dust and not like wire.
  add(point: Point, jitter = 0.02): void {
    if (this.used >= this.count) return;
    const at = this.used * 3;
    this.points[at] = point[0] + (this.random() - 0.5) * jitter * 2;
    this.points[at + 1] = point[1] + (this.random() - 0.5) * jitter * 2;
    this.points[at + 2] = point[2] + (this.random() - 0.5) * jitter * 2;
    this.used += 1;
  }

  // Spreads `amount` points evenly along a path, where at(0) is its start and at(1) its end.
  path(amount: number, at: (t: number) => Point, jitter = 0.02): void {
    const total = Math.min(Math.round(amount), this.remaining);
    for (let i = 0; i < total; i += 1) {
      this.add(at(total === 1 ? 0 : i / (total - 1)), jitter);
    }
  }

  // Spreads points along straight strokes joined end to end, by length.
  polyline(amount: number, corners: ReadonlyArray<Point>, jitter = 0.02): void {
    const lengths: number[] = [];
    let whole = 0;
    for (let i = 1; i < corners.length; i += 1) {
      const a = corners[i - 1] as Point;
      const b = corners[i] as Point;
      const length = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      lengths.push(length);
      whole += length;
    }
    this.path(
      amount,
      (t) => {
        let left = t * whole;
        for (let i = 0; i < lengths.length; i += 1) {
          const length = lengths[i] as number;
          if (left <= length || i === lengths.length - 1) {
            const a = corners[i] as Point;
            const b = corners[i + 1] as Point;
            const k = length === 0 ? 0 : Math.min(1, left / length);
            return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
          }
          left -= length;
        }
        return corners[0] as Point;
      },
      jitter,
    );
  }

  // Whatever is left over goes on the last path, so every shape has exactly `count` points.
  finish(at: (t: number) => Point, jitter = 0.02): Float32Array {
    this.path(this.remaining, at, jitter);
    return this.points;
  }
}

const TAU = Math.PI * 2;

function pi(count: number, random: () => number): Float32Array {
  const cloud = new Cloud(count, random);
  // The bar across the top, with the small hook on its left end.
  cloud.polyline(count * 0.36, [
    [-1.15, 0.48, 0],
    [-0.95, 0.72, 0],
    [1.1, 0.72, 0],
  ]);
  // The left leg, leaning a little.
  cloud.path(count * 0.3, (t) => [-0.42 - 0.16 * t * t, 0.72 - 1.55 * t, 0]);
  // The right leg, which flicks out at the foot.
  return cloud.finish((t) => [
    0.42 + 0.05 * t + 0.42 * Math.max(0, t - 0.72) ** 1.4 * 6,
    0.72 - 1.55 * Math.min(1, t * 1.08),
    0,
  ]);
}

function atom(count: number, random: () => number): Float32Array {
  const cloud = new Cloud(count, random);
  // The nucleus: a small, dense ball.
  for (let i = 0, n = Math.round(count * 0.12); i < n; i += 1) {
    const angle = random() * TAU;
    const lift = Math.acos(2 * random() - 1);
    const radius = 0.17 * Math.cbrt(random());
    cloud.add(
      [
        radius * Math.sin(lift) * Math.cos(angle),
        radius * Math.sin(lift) * Math.sin(angle),
        radius * Math.cos(lift),
      ],
      0,
    );
  }
  // Three electron orbits: the same ellipse, turned 60 degrees each time.
  const orbit =
    (turn: number) =>
    (t: number): Point => {
      const x = 1.25 * Math.cos(t * TAU);
      const y = 0.42 * Math.sin(t * TAU);
      return [
        x * Math.cos(turn) - y * Math.sin(turn),
        x * Math.sin(turn) + y * Math.cos(turn),
        0.35 * Math.sin(t * TAU),
      ];
    };
  cloud.path(count * 0.29, orbit(0));
  cloud.path(count * 0.29, orbit(Math.PI / 3));
  return cloud.finish(orbit((2 * Math.PI) / 3));
}

function dna(count: number, random: () => number): Float32Array {
  const cloud = new Cloud(count, random);
  const lean = -0.38;
  // A point on the helix: `along` runs from -1 (bottom) to 1 (top), `side` picks the strand.
  const strand = (along: number, side: number, reach = 1): Point => {
    const angle = along * 4.4 + side * Math.PI;
    const x = 0.46 * reach * Math.cos(angle);
    const y = along * 1.15;
    const z = 0.46 * reach * Math.sin(angle);
    // Lean the whole helix over, which reads better than a bolt-upright one.
    return [x * Math.cos(lean) - y * Math.sin(lean), x * Math.sin(lean) + y * Math.cos(lean), z];
  };
  cloud.path(count * 0.36, (t) => strand(t * 2 - 1, 0));
  cloud.path(count * 0.36, (t) => strand(t * 2 - 1, 1));
  // The rungs that join the two strands.
  const rungs = 14;
  return cloud.finish((t) => {
    const rung = Math.min(rungs - 1, Math.floor(t * rungs));
    const across = t * rungs - rung;
    return strand(((rung + 0.5) / rungs) * 2 - 1, 0, 1 - 2 * across);
  }, 0.012);
}

function sigma(count: number, random: () => number): Float32Array {
  const cloud = new Cloud(count, random);
  // The two small serifs, then the one long stroke.
  cloud.polyline(count * 0.06, [
    [0.85, 0.62, 0],
    [0.85, 0.9, 0],
  ]);
  cloud.polyline(count * 0.06, [
    [0.85, -0.62, 0],
    [0.85, -0.9, 0],
  ]);
  cloud.polyline(
    cloud.remaining,
    [
      [0.85, 0.9, 0],
      [-0.8, 0.9, 0],
      [0.12, 0, 0],
      [-0.8, -0.9, 0],
      [0.85, -0.9, 0],
    ],
    0.03,
  );
  return cloud.points;
}

function book(count: number, random: () => number): Float32Array {
  const cloud = new Cloud(count, random);
  // A point on an open page: `out` runs from the spine (0) to the page edge (1),
  // `up` from the bottom (0) to the top (1). The page bulges up near the spine.
  const page = (side: number, out: number, up: number): Point => [
    side * 1.3 * out,
    -0.62 + 1.05 * up + 0.2 * Math.sin(out * Math.PI * 0.9) - 0.12 * out,
    -0.3 * Math.sin(out * Math.PI * 0.5),
  ];
  for (const side of [-1, 1]) {
    cloud.path(count * 0.1, (t) => page(side, t, 1));
    cloud.path(count * 0.1, (t) => page(side, t, 0));
    cloud.path(count * 0.06, (t) => page(side, 1, t));
    // Lines of "text" across the page.
    for (const up of [0.78, 0.6, 0.42, 0.24]) {
      cloud.path(count * 0.045, (t) => page(side, 0.14 + 0.72 * t, up), 0.008);
    }
  }
  // The spine.
  return cloud.finish((t) => page(1, 0, t));
}

export const SHAPE_NAMES = ['pi', 'atom', 'dna', 'sigma', 'book'] as const;
export type ShapeName = (typeof SHAPE_NAMES)[number];

const builders: Record<ShapeName, (count: number, random: () => number) => Float32Array> = {
  pi,
  atom,
  dna,
  sigma,
  book,
};

// Builds every shape with the same number of points, so point i of one shape can fly
// to point i of the next.
export function buildShapes(count: number, seed = 7): Record<ShapeName, Float32Array> {
  const shapes = {} as Record<ShapeName, Float32Array>;
  SHAPE_NAMES.forEach((name, index) => {
    const points = builders[name](count, createRandom(seed + index * 101));
    // Shuffle, so neighbours in one shape scatter to different places in the next.
    // Without this a whole stroke would slide across together.
    const order = createRandom(seed * 13 + index);
    for (let i = count - 1; i > 0; i -= 1) {
      const j = Math.floor(order() * (i + 1));
      for (let axis = 0; axis < 3; axis += 1) {
        const held = points[i * 3 + axis] as number;
        points[i * 3 + axis] = points[j * 3 + axis] as number;
        points[j * 3 + axis] = held;
      }
    }
    shapes[name] = points;
  });
  return shapes;
}
