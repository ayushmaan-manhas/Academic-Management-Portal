import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';

// The map's look. The tiles are OpenFreeMap's free vector tiles (OpenStreetMap data),
// which need no key. We start from their dark or light style and recolour a few layers
// with our own theme tokens, so the map matches the rest of the site.

export interface LatLng {
  lat: number;
  lng: number;
}

export const STYLE_URLS = {
  dark: 'https://tiles.openfreemap.org/styles/dark',
  light: 'https://tiles.openfreemap.org/styles/positron',
} as const;

// If OpenFreeMap cannot be reached, the map falls back to OpenStreetMap's own picture
// tiles. They are plainer and cannot be recoloured, but the map keeps working.
export const RASTER_FALLBACK: StyleSpecification = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      maxzoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm' }],
};

// Where the map looks before it knows anything: the whole of India.
export const INDIA_VIEW = { latitude: 22.6, longitude: 79.4, zoom: 3.6 } as const;

export interface MapColors {
  brand: string;
  leaf: string;
  ink: string;
  surface: string;
  raised: string;
}

// MapLibre paints on a canvas, which cannot read CSS variables. So the theme tokens are
// read from the page here and handed to the map as plain colour values.
export function readMapColors(): MapColors {
  const styles = getComputedStyle(document.documentElement);
  const token = (name: string, fallback: string): string =>
    styles.getPropertyValue(name).trim() || fallback;
  return {
    brand: token('--color-brand', 'currentColor'),
    leaf: token('--color-leaf', 'currentColor'),
    ink: token('--color-ink', 'currentColor'),
    surface: token('--color-surface-base', 'transparent'),
    raised: token('--color-surface-raised', 'transparent'),
  };
}

function parseHex(color: string): [number, number, number] | null {
  const match = /^#([0-9a-f]{6})$/i.exec(color);
  const hex = match?.[1];
  if (!hex) return null;
  return [
    parseInt(hex.slice(0, 2), 16),
    parseInt(hex.slice(2, 4), 16),
    parseInt(hex.slice(4, 6), 16),
  ];
}

// Blends two token colours: amount 0 gives `base`, 1 gives `tint`.
export function mixColors(base: string, tint: string, amount: number): string {
  const from = parseHex(base);
  const to = parseHex(tint);
  if (!from || !to) return base;
  const channel = (index: 0 | 1 | 2): number =>
    Math.round(from[index] + (to[index] - from[index]) * amount);
  return `rgb(${channel(0)} ${channel(1)} ${channel(2)})`;
}

// Recolours the base style's background, water, parks and buildings with theme tokens.
// It only touches layers that exist, so it is safe on any style, including the fallback.
export function tintBaseStyle(map: MapLibreMap, colors: MapColors): void {
  type PaintProperty = Parameters<MapLibreMap['setPaintProperty']>[1];
  const paint: ReadonlyArray<[RegExp, PaintProperty, string]> = [
    [/^background$/, 'background-color', colors.raised],
    [/^water$/, 'fill-color', mixColors(colors.surface, colors.brand, 0.24)],
    [/^waterway$/, 'line-color', mixColors(colors.surface, colors.brand, 0.3)],
    [/^(landuse_park|park)$/, 'fill-color', mixColors(colors.raised, colors.leaf, 0.14)],
    [/^landuse_residential$/, 'fill-color', mixColors(colors.raised, colors.ink, 0.03)],
    [/^building$/, 'fill-color', mixColors(colors.raised, colors.ink, 0.08)],
  ];
  for (const layer of map.getStyle().layers) {
    for (const [pattern, property, color] of paint) {
      if (pattern.test(layer.id)) map.setPaintProperty(layer.id, property, color);
    }
  }
}

// A circle on the globe as a ring of points, for the "search radius" outline.
// GeoJSON wants each point as [longitude, latitude].
export function circleRing(center: LatLng, radiusKm: number, steps = 96): [number, number][] {
  const EARTH_RADIUS_KM = 6371;
  const toRad = (deg: number): number => (deg * Math.PI) / 180;
  const toDeg = (rad: number): number => (rad * 180) / Math.PI;
  const lat1 = toRad(center.lat);
  const lng1 = toRad(center.lng);
  const angular = radiusKm / EARTH_RADIUS_KM;

  const ring: [number, number][] = [];
  for (let step = 0; step <= steps; step += 1) {
    const bearing = (step / steps) * 2 * Math.PI;
    const lat2 = Math.asin(
      Math.sin(lat1) * Math.cos(angular) + Math.cos(lat1) * Math.sin(angular) * Math.cos(bearing),
    );
    const lng2 =
      lng1 +
      Math.atan2(
        Math.sin(bearing) * Math.sin(angular) * Math.cos(lat1),
        Math.cos(angular) - Math.sin(lat1) * Math.sin(lat2),
      );
    ring.push([toDeg(lng2), toDeg(lat2)]);
  }
  return ring;
}
