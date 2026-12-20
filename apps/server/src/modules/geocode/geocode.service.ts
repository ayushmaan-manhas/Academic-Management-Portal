import { z } from 'zod';
import type { GeocodeResult } from '@study-shack/shared';
import { getEnv } from '../../config/env.js';
import { AppError } from '../../lib/app-error.js';
import { logger } from '../../lib/logger.js';
import { GeocodeCacheModel } from './geocode-cache.model.js';

// "Geocoding" turns a place name or PIN code into map coordinates. We use Nominatim,
// OpenStreetMap's free service. Its rules shape this file:
// - at most 1 request per second, from the whole app
// - a User-Agent header that names the app
// - cache the answers
// - no search-as-you-type (the website only searches when the form is submitted)
// The browser never calls Nominatim itself. It calls our /geocode route, so every
// visitor's search goes through this one queue and cache.

export interface Geocoder {
  search(text: string): Promise<GeocodeResult[]>;
}

interface GeocoderOptions {
  // Replaced by a fake in tests, so they never call the real service.
  fetchImpl?: typeof fetch;
  // The shortest wait between two requests, in milliseconds.
  minGapMs?: number;
  // How many searches may wait in line before new ones are turned away.
  maxWaiting?: number;
  url?: string;
  userAgent?: string;
}

// Nominatim sends latitude and longitude as separate text fields.
const nominatimSchema = z.array(
  z.object({
    display_name: z.string(),
    lat: z.coerce.number(),
    lon: z.coerce.number(),
  }),
);

const unavailable = (): AppError =>
  new AppError(
    502,
    'GEOCODER_UNAVAILABLE',
    'The place search is not answering right now. Try again in a minute, or pick a city instead.',
  );

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

export function normaliseQuery(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ');
}

export function createGeocoder(options: GeocoderOptions = {}): Geocoder {
  const fetchImpl = options.fetchImpl ?? fetch;
  const minGapMs = options.minGapMs ?? 1100;
  const maxWaiting = options.maxWaiting ?? 10;

  // The queue is a chain of promises: each request starts only after the one before it
  // has finished and the gap has passed. `waiting` counts the requests in the chain.
  let chain: Promise<unknown> = Promise.resolve();
  let lastCallAt = 0;
  let waiting = 0;

  async function callNominatim(query: string): Promise<GeocodeResult[]> {
    const env = getEnv();
    const url = new URL(options.url ?? env.GEOCODER_URL);
    url.searchParams.set('q', query);
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('countrycodes', 'in');
    url.searchParams.set('limit', '5');

    let response: Response;
    try {
      response = await fetchImpl(url, {
        headers: {
          'User-Agent': options.userAgent ?? env.GEOCODER_USER_AGENT,
          'Accept-Language': 'en',
        },
        signal: AbortSignal.timeout(8000),
      });
    } catch (error) {
      logger.warn(
        { reason: error instanceof Error ? error.message : String(error) },
        'Geocoder request failed',
      );
      throw unavailable();
    }
    if (!response.ok) {
      logger.warn({ status: response.status }, 'Geocoder answered with an error');
      throw unavailable();
    }

    const parsed = nominatimSchema.safeParse(await response.json());
    if (!parsed.success) throw unavailable();
    // Named fields from here on, so latitude and longitude cannot be swapped.
    return parsed.data.map((place) => ({
      label: place.display_name,
      lat: place.lat,
      lng: place.lon,
    }));
  }

  function enqueue(query: string): Promise<GeocodeResult[]> {
    if (waiting >= maxWaiting) {
      throw new AppError(
        503,
        'GEOCODER_BUSY',
        'Many people are searching right now. Try again in a few seconds.',
      );
    }
    waiting += 1;
    const run = chain.then(async () => {
      const wait = lastCallAt + minGapMs - Date.now();
      if (wait > 0) await sleep(wait);
      lastCallAt = Date.now();
      return callNominatim(query);
    });
    // The chain itself must never break, or one failure would block every later search.
    chain = run.then(
      () => undefined,
      () => undefined,
    );
    return run.finally(() => {
      waiting -= 1;
    });
  }

  return {
    async search(text) {
      const query = normaliseQuery(text);
      const hit = await GeocodeCacheModel.findOne({ query }).lean();
      if (hit) return hit.results;

      const results = await enqueue(query);
      // Two people may search the same new place at once; the second save is simply an update.
      await GeocodeCacheModel.updateOne(
        { query },
        { $set: { results }, $setOnInsert: { createdAt: new Date() } },
        { upsert: true },
      );
      return results;
    },
  };
}
