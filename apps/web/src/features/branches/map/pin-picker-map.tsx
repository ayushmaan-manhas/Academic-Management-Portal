import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { MapPin } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AttributionControl,
  Map as MapView,
  Marker,
  NavigationControl,
  type MapRef,
} from 'react-map-gl/maplibre';
import { useTheme } from '../../../app/theme/theme-provider.tsx';
import { cn } from '../../../lib/cn.ts';
import { useReducedMotion } from '../../../motion/motion-preference.tsx';
import './map.css';
import {
  INDIA_VIEW,
  RASTER_FALLBACK,
  readMapColors,
  STYLE_URLS,
  tintBaseStyle,
  type LatLng,
} from './map-style.ts';

maplibregl.setWorkerUrl(workerUrl);

export interface PinPickerMapProps {
  // Where the pin is, or null before one has been dropped.
  value: LatLng | null;
  onChange: (point: LatLng) => void;
  label: string;
  className?: string;
}

// Six decimal places is about 10 cm on the ground: plenty for a building.
const round = (value: number): number => Math.round(value * 1e6) / 1e6;

// The admin's map for placing a branch: click anywhere to drop the pin, or drag it.
export default function PinPickerMap({ value, onChange, label, className }: PinPickerMapProps) {
  const mapRef = useRef<MapRef>(null);
  const { theme } = useTheme();
  const reduced = useReducedMotion();
  const [loaded, setLoaded] = useState(false);
  const [useFallback, setUseFallback] = useState(false);

  const tint = useCallback((): void => {
    const map = mapRef.current?.getMap();
    if (map?.isStyleLoaded()) tintBaseStyle(map, readMapColors());
  }, []);

  // When the pin is moved from outside (an address search, or loading a saved branch),
  // bring it into view. A pin the admin just dropped is already on screen, so the map stays put.
  useEffect(() => {
    const map = mapRef.current;
    if (!loaded || !map || !value) return;
    if (map.getBounds().contains([value.lng, value.lat]) && map.getZoom() >= 11) return;
    map.flyTo({
      center: [value.lng, value.lat],
      zoom: Math.max(map.getZoom(), 15),
      duration: reduced ? 0 : 1200,
    });
  }, [loaded, value, reduced]);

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
          value ? { latitude: value.lat, longitude: value.lng, zoom: 15 } : INDIA_VIEW
        }
        minZoom={3}
        attributionControl={false}
        cursor="crosshair"
        onClick={(event) =>
          onChange({ lat: round(event.lngLat.lat), lng: round(event.lngLat.lng) })
        }
        onLoad={() => {
          setLoaded(true);
          tint();
        }}
        onStyleData={tint}
        onError={() => {
          if (!loaded) setUseFallback(true);
        }}
        style={{ width: '100%', height: '100%' }}
      >
        <AttributionControl compact={false} position="bottom-right" />
        <NavigationControl position="top-right" showCompass={false} />
        {value ? (
          <Marker
            latitude={value.lat}
            longitude={value.lng}
            anchor="bottom"
            draggable
            onDragEnd={(event) =>
              onChange({ lat: round(event.lngLat.lat), lng: round(event.lngLat.lng) })
            }
          >
            <span className="relative block cursor-grab active:cursor-grabbing">
              <MapPin
                aria-hidden="true"
                className="size-11 fill-leaf text-on-leaf drop-shadow-lg"
                strokeWidth={1.5}
              />
              <span className="sr-only">The branch pin. Drag it to move it.</span>
            </span>
          </Marker>
        ) : null}
      </MapView>
    </div>
  );
}
