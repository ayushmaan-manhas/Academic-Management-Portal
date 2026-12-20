import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
// MapLibre draws its tiles in a background worker. Bundlers cannot find that file by
// themselves, so its address is asked for here ("?url") and handed over below.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AttributionControl,
  Layer,
  Map as MapView,
  Marker,
  NavigationControl,
  Source,
  type LayerProps,
  type MapLayerMouseEvent,
  type MapRef,
} from 'react-map-gl/maplibre';
import { useTheme } from '../../../app/theme/theme-provider.tsx';
import { cn } from '../../../lib/cn.ts';
import { useFinePointer } from '../../../lib/use-media-query.ts';
import { useReducedMotion } from '../../../motion/motion-preference.tsx';
import './map.css';
import {
  circleRing,
  INDIA_VIEW,
  RASTER_FALLBACK,
  readMapColors,
  STYLE_URLS,
  tintBaseStyle,
  type LatLng,
  type MapColors,
} from './map-style.ts';

maplibregl.setWorkerUrl(workerUrl);

export interface MapBranch {
  id: string;
  name: string;
  location: LatLng;
}

export interface BranchMapProps {
  branches: ReadonlyArray<MapBranch>;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  // The search point: the visitor's position, or the place they searched for.
  origin?: LatLng | null;
  // Draws a ring this far around the origin.
  radiusKm?: number | null;
  // What the map shows, for screen readers.
  label: string;
  // Moves the keyboard focus onto the map once it has loaded. Set when the visitor asked
  // for the map with a button, which is gone by then.
  focusOnLoad?: boolean;
  className?: string;
}

const PINS = 'branches';
const CLUSTER_LAYER = 'branch-clusters';
const PIN_LAYER = 'branch-pins';

// The pins are drawn by the map itself (as layers), not as HTML elements, so that
// hundreds of them stay smooth and can be clustered. The list beside the map carries
// the same branches for keyboard and screen-reader users.
function pinLayers(colors: MapColors, selectedId: string): LayerProps[] {
  const isSelected: maplibregl.ExpressionSpecification = ['==', ['get', 'id'], selectedId];
  return [
    {
      id: CLUSTER_LAYER,
      type: 'circle',
      source: PINS,
      filter: ['has', 'point_count'],
      paint: {
        'circle-color': colors.brand,
        'circle-radius': ['step', ['get', 'point_count'], 17, 4, 21, 8, 25],
        'circle-stroke-width': 7,
        'circle-stroke-color': colors.brand,
        'circle-stroke-opacity': 0.28,
      },
    },
    {
      id: 'branch-pin-glow',
      type: 'circle',
      source: PINS,
      filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-color': ['case', isSelected, colors.leaf, colors.brand],
        'circle-radius': ['case', isSelected, 26, 17],
        'circle-opacity': ['case', isSelected, 0.38, 0.24],
        'circle-blur': 0.7,
      },
    },
    {
      id: PIN_LAYER,
      type: 'circle',
      source: PINS,
      filter: ['!', ['has', 'point_count']],
      paint: {
        'circle-color': ['case', isSelected, colors.leaf, colors.brand],
        'circle-radius': ['case', isSelected, 10, 7.5],
        'circle-stroke-width': 2.5,
        'circle-stroke-color': colors.surface,
      },
    },
  ];
}

function ringLayers(colors: MapColors): LayerProps[] {
  return [
    {
      id: 'radius-fill',
      type: 'fill',
      source: 'radius',
      paint: { 'fill-color': colors.brand, 'fill-opacity': 0.07 },
    },
    {
      id: 'radius-glow',
      type: 'line',
      source: 'radius',
      paint: { 'line-color': colors.brand, 'line-width': 10, 'line-blur': 9, 'line-opacity': 0.4 },
    },
    {
      id: 'radius-line',
      type: 'line',
      source: 'radius',
      paint: { 'line-color': colors.brand, 'line-width': 1.75, 'line-opacity': 0.9 },
    },
  ];
}

// Everything the camera must take in: the branches, the search point and its ring.
function boundsToShow(
  branches: ReadonlyArray<MapBranch>,
  origin: LatLng | null,
  radiusKm: number | null,
): maplibregl.LngLatBounds | null {
  const points: LatLng[] = branches.map((branch) => branch.location);
  if (origin) {
    points.push(origin);
    if (radiusKm) {
      for (const [lng, lat] of circleRing(origin, radiusKm, 8)) points.push({ lat, lng });
    }
  }
  if (points.length === 0) return null;

  const bounds = new maplibregl.LngLatBounds();
  // MapLibre order: [longitude, latitude].
  for (const point of points) bounds.extend([point.lng, point.lat]);
  return bounds;
}

const FRAMING = { padding: 56, maxZoom: 14 } as const;

// The interactive map of branches. It is a default export so it can be loaded lazily:
// MapLibre is large, and only the pages with a map should download it.
export default function BranchMap({
  branches,
  selectedId = null,
  onSelect,
  origin = null,
  radiusKm = null,
  label,
  focusOnLoad = false,
  className,
}: BranchMapProps) {
  const mapRef = useRef<MapRef>(null);
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const finePointer = useFinePointer();
  const [loaded, setLoaded] = useState(false);
  const [useFallback, setUseFallback] = useState(false);
  const [colors, setColors] = useState<MapColors>(() => readMapColors());

  // The theme attribute is on <html> by the time this effect runs.
  useEffect(() => {
    setColors(readMapColors());
  }, [theme]);

  const tint = useCallback((): void => {
    const map = mapRef.current?.getMap();
    if (map?.isStyleLoaded()) tintBaseStyle(map, readMapColors());
  }, []);

  const pinData = useMemo(
    () => ({
      type: 'FeatureCollection' as const,
      features: branches.map((branch) => ({
        type: 'Feature' as const,
        // GeoJSON order: [longitude, latitude].
        geometry: {
          type: 'Point' as const,
          coordinates: [branch.location.lng, branch.location.lat],
        },
        properties: { id: branch.id, name: branch.name },
      })),
    }),
    [branches],
  );

  const ringData = useMemo(
    () =>
      origin && radiusKm
        ? {
            type: 'Feature' as const,
            geometry: { type: 'Polygon' as const, coordinates: [circleRing(origin, radiusKm)] },
            properties: {},
          }
        : null,
    [origin, radiusKm],
  );

  // Moving the camera. Under reduced motion it jumps instead of flying.
  const duration = reduced ? 0 : 1400;
  // A text key, so the effect below runs when the set of points changes, not on every render.
  const frameKey = JSON.stringify([
    branches.map((branch) => [branch.location.lat, branch.location.lng]),
    origin,
    radiusKm,
  ]);

  // The map opens with everything already in frame. Opening on one branch and flying
  // out to the rest would draw a second and a half of frames, and fetch the tiles of
  // every zoom level on the way, while the page is still loading. The camera flies
  // only when the points change later: a search, or another city.
  const [firstView] = useState(() => {
    const bounds = boundsToShow(branches, origin, radiusKm);
    return {
      key: bounds ? frameKey : null,
      bounds: bounds ? bounds.toArray() : null,
    };
  });
  const framedKey = useRef(firstView.key);

  // Frame everything that matters: the branches, the search point and its ring.
  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map || framedKey.current === frameKey) return;
    const bounds = boundsToShow(branches, origin, radiusKm);
    if (!bounds) return;
    framedKey.current = frameKey;
    map.fitBounds(bounds, { ...FRAMING, duration });
    // frameKey stands in for branches, origin and radiusKm.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, frameKey, duration]);

  // Fly to the branch that was picked in the list or on the map.
  useEffect(() => {
    const map = mapRef.current;
    const branch = branches.find((item) => item.id === selectedId);
    if (!loaded || !map || !branch) return;
    map.flyTo({
      center: [branch.location.lng, branch.location.lat],
      zoom: Math.max(map.getZoom(), 13.5),
      duration,
    });
    // Only a new selection should move the camera, not a refreshed list.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, selectedId]);

  const handleClick = (event: MapLayerMouseEvent): void => {
    const feature = event.features?.[0];
    const map = mapRef.current?.getMap();
    if (!feature || !map) return;
    // GeoJSON writes a point as [longitude, latitude].
    const geometry = feature.geometry as { type: string; coordinates?: unknown };
    if (geometry.type !== 'Point' || !Array.isArray(geometry.coordinates)) return;
    const [lng, lat] = geometry.coordinates as [number | undefined, number | undefined];
    if (lng === undefined || lat === undefined) return;

    const properties = feature.properties as { id?: string; cluster_id?: number };
    if (properties.cluster_id !== undefined) {
      // A cluster: zoom in just far enough for it to split apart.
      const source = map.getSource<maplibregl.GeoJSONSource>(PINS);
      void source?.getClusterExpansionZoom(properties.cluster_id).then((zoom) => {
        map.easeTo({ center: [lng, lat], zoom: zoom + 0.4, duration: reduced ? 0 : 600 });
      });
      return;
    }
    if (properties.id) onSelect?.(properties.id);
  };

  // A slight 3D tilt on desktop. Phones stay flat: tilt makes a small map harder to read.
  const pitch = finePointer && !reduced ? 42 : 0;

  return (
    <div
      role="region"
      aria-label={label}
      className={cn('relative isolate overflow-hidden rounded-card', className)}
    >
      <MapView
        ref={mapRef}
        mapLib={maplibregl}
        mapStyle={useFallback ? RASTER_FALLBACK : STYLE_URLS[theme]}
        initialViewState={
          firstView.bounds
            ? { bounds: firstView.bounds, fitBoundsOptions: FRAMING, pitch }
            : INDIA_VIEW
        }
        maxPitch={60}
        minZoom={3}
        attributionControl={false}
        interactiveLayerIds={[CLUSTER_LAYER, PIN_LAYER]}
        cursor="grab"
        onClick={handleClick}
        onMouseEnter={(event) => {
          event.target.getCanvas().style.cursor = 'pointer';
        }}
        onMouseLeave={(event) => {
          event.target.getCanvas().style.cursor = '';
        }}
        onLoad={(event) => {
          setLoaded(true);
          tint();
          if (focusOnLoad) event.target.getCanvas().focus({ preventScroll: true });
        }}
        onStyleData={tint}
        onError={() => {
          // The style could not be fetched before the map ever showed: use the fallback.
          if (!loaded) setUseFallback(true);
        }}
        style={{ width: '100%', height: '100%' }}
      >
        <AttributionControl compact={false} position="bottom-right" />
        <NavigationControl position="top-right" showCompass={pitch > 0} visualizePitch />

        {ringData ? (
          <Source id="radius" type="geojson" data={ringData}>
            {ringLayers(colors).map((layer) => (
              <Layer key={layer.id} {...layer} />
            ))}
          </Source>
        ) : null}

        <Source
          id={PINS}
          type="geojson"
          data={pinData}
          cluster
          clusterRadius={44}
          clusterMaxZoom={12}
        >
          {pinLayers(colors, selectedId ?? '').map((layer) => (
            <Layer key={layer.id} {...layer} />
          ))}
          {/* The count inside a cluster. The fallback style has no fonts, so it goes without. */}
          {useFallback ? null : (
            <Layer
              id="branch-cluster-count"
              type="symbol"
              source={PINS}
              filter={['has', 'point_count']}
              layout={{
                'text-field': ['get', 'point_count_abbreviated'],
                'text-font': ['Noto Sans Regular'],
                'text-size': 14,
                'text-allow-overlap': true,
              }}
              paint={{ 'text-color': colors.surface }}
            />
          )}
        </Source>

        {origin ? (
          <Marker latitude={origin.lat} longitude={origin.lng} anchor="center">
            {/* "You are here": a dot with a ring that keeps pulsing outwards. */}
            <span aria-hidden="true" className="relative grid size-5 place-items-center">
              <span className="absolute inset-0 animate-pulse-ring rounded-full bg-leaf" />
              <span className="relative size-3.5 rounded-full border-2 border-surface-base bg-leaf shadow-glow-leaf" />
            </span>
          </Marker>
        ) : null}
      </MapView>
    </div>
  );
}
