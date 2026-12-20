import { model, Schema } from 'mongoose';
import type { GeocodeResult } from '@study-shack/shared';

// Answers from the geocoder, kept for 30 days. Nominatim asks apps to cache, and a
// place name does not move, so the same search never needs to be sent twice.
export interface GeocodeCache {
  // The search text, lowercased with single spaces.
  query: string;
  results: GeocodeResult[];
  createdAt: Date;
}

const geocodeCacheSchema = new Schema<GeocodeCache>({
  query: { type: String, required: true, unique: true },
  results: {
    type: [
      {
        _id: false,
        label: { type: String, required: true },
        lat: { type: Number, required: true },
        lng: { type: Number, required: true },
      },
    ],
    default: [],
  },
  // A TTL index: MongoDB deletes the document by itself once it is this old.
  createdAt: { type: Date, default: () => new Date(), expires: 30 * 24 * 60 * 60 },
});

export const GeocodeCacheModel = model<GeocodeCache>('GeocodeCache', geocodeCacheSchema);
