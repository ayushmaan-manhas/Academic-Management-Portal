import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type {
  AcademySettings,
  BranchCity,
  BranchDetail,
  CourseSummary,
  GeocodeResult,
  PublicBranch,
  PublicStats,
} from '@study-shack/shared';
import { apiGet, apiGetList } from '../../lib/api-client.ts';
import { takeEarlyBranch } from './early-branch.ts';

// Server data for the public pages. Only types are imported from the shared package
// here, because Home and the footer use these hooks.

const MINUTE = 60_000;

// Every active branch. There are only a few, so one request fetches them all.
export function useBranches(city?: string) {
  return useQuery({
    queryKey: ['branches', { city: city ?? null }],
    queryFn: async ({ signal }) => {
      const query = new URLSearchParams({ limit: '100' });
      if (city) query.set('city', city);
      return (await apiGetList<PublicBranch>(`/branches?${query.toString()}`, signal)).items;
    },
    staleTime: 5 * MINUTE,
    placeholderData: keepPreviousData,
  });
}

export function useBranchCities() {
  return useQuery({
    queryKey: ['branches', 'cities'],
    queryFn: ({ signal }) => apiGet<BranchCity[]>('/branches/cities', signal),
    staleTime: 5 * MINUTE,
  });
}

export interface NearbySearch {
  lat: number;
  lng: number;
  radiusKm: number;
}

// Branches within the radius of a point, nearest first. Off until there is a point.
export function useNearbyBranches(search: NearbySearch | null) {
  return useQuery({
    queryKey: ['branches', 'nearby', search],
    queryFn: ({ signal }) => {
      if (!search) return Promise.resolve([]);
      const query = new URLSearchParams({
        lat: String(search.lat),
        lng: String(search.lng),
        radiusKm: String(search.radiusKm),
      });
      return apiGet<PublicBranch[]>(`/branches/nearby?${query.toString()}`, signal);
    },
    enabled: search !== null,
    staleTime: 5 * MINUTE,
    placeholderData: keepPreviousData,
  });
}

// Where one branch's page data is kept. app/providers.tsx uses it too.
export const branchDetailKey = (slug: string | undefined) => ['branches', 'detail', slug] as const;

export function useBranch(slug: string | undefined) {
  return useQuery({
    queryKey: branchDetailKey(slug),
    queryFn: async ({ signal }) => {
      // On a page opened directly, index.html has already asked for this branch.
      const early = slug ? await takeEarlyBranch(slug) : null;
      return early ?? apiGet<BranchDetail>(`/branches/${slug ?? ''}`, signal);
    },
    enabled: Boolean(slug),
    staleTime: 5 * MINUTE,
    // A branch that does not exist will not appear by asking again.
    retry: false,
  });
}

export function usePublicStats() {
  return useQuery({
    queryKey: ['public', 'stats'],
    queryFn: ({ signal }) => apiGet<PublicStats>('/public/stats', signal),
    staleTime: 10 * MINUTE,
  });
}

export function useAcademy() {
  return useQuery({
    queryKey: ['public', 'academy'],
    queryFn: ({ signal }) => apiGet<AcademySettings>('/public/academy', signal),
    staleTime: 10 * MINUTE,
  });
}

export function useCoursesExplore() {
  return useQuery({
    queryKey: ['courses', 'explore'],
    queryFn: ({ signal }) => apiGet<CourseSummary[]>('/courses/explore', signal),
    staleTime: 10 * MINUTE,
  });
}

// Turns an area name or PIN code into map points, through the server's Nominatim proxy.
// Call it when a search form is submitted, never on each keystroke.
export function geocode(text: string, signal?: AbortSignal): Promise<GeocodeResult[]> {
  return apiGet<GeocodeResult[]>(`/geocode?q=${encodeURIComponent(text)}`, signal);
}

// A branch's address on one line.
export function addressLine(branch: Pick<PublicBranch, 'address'>): string {
  const { line1, area, city, pincode } = branch.address;
  return `${line1}, ${area}, ${city} ${pincode}`;
}
