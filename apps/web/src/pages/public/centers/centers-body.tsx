import { useQuery } from '@tanstack/react-query';
import { LocateFixed, MapPinOff, MapPinned, Search, WifiOff } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import type { PublicBranch, RADIUS_CHOICES_KM } from '@study-shack/shared';
import {
  Button,
  ChoiceChips,
  EmptyState,
  Input,
  Notice,
  Select,
  Skeleton,
  SkeletonGroup,
  type ChipOption,
  type SelectOption,
} from '../../../components/ui/index.ts';
import { BranchCard } from '../../../features/branches/branch-card.tsx';
import {
  geocode,
  useBranchCities,
  useBranches,
  useNearbyBranches,
} from '../../../features/branches/branch-queries.ts';
import { LazyBranchMap } from '../../../features/branches/map/lazy-map.tsx';
import {
  GEOLOCATION_MESSAGES,
  useGeolocation,
} from '../../../features/branches/use-geolocation.ts';
import { ApiError } from '../../../lib/api-client.ts';
import { useReducedMotion } from '../../../motion/motion-preference.tsx';
import { Reveal } from '../../../motion/reveal.tsx';

type RadiusValue = `${(typeof RADIUS_CHOICES_KM)[number]}`;

const DEFAULT_RADIUS: RadiusValue = '30';
// The choices are written out here, and only the type comes from the shared package:
// importing the list itself would bring every checking rule (and Zod) into this page's
// download. The Record type refuses a list that misses a shared choice or adds one.
const RADIUS_LABELS: Record<RadiusValue, string> = {
  '5': '5 km',
  '10': '10 km',
  '20': '20 km',
  '30': '30 km',
};
const radiusOptions: ReadonlyArray<ChipOption<RadiusValue>> = (
  Object.keys(RADIUS_LABELS) as RadiusValue[]
)
  .sort((a, b) => Number(a) - Number(b))
  .map((value) => ({ value, label: RADIUS_LABELS[value] }));
const isRadius = (value: string | null): value is RadiusValue =>
  radiusOptions.some((option) => option.value === value);

const ALL_CITIES = 'all';

const plural = (count: number): string => (count === 1 ? '1 branch' : `${count} branches`);

// "Sector 35, Chandigarh, 160022, India" becomes "Sector 35, Chandigarh".
const shortPlace = (label: string): string => label.split(',').slice(0, 2).join(',').trim();

// Everything on Find a center below the heading: the search, the map and the list. The
// heading itself is in centers-page.tsx, which comes with the first download.
//
// The address bar holds the search (?city=, ?q=, ?near=me, ?r=), so a
// search can be shared or bookmarked, and the Back button returns to the one before.
export function CentersBody() {
  const [params, setParams] = useSearchParams();
  const reduced = useReducedMotion();
  const geo = useGeolocation();

  const city = params.get('city') ?? '';
  const placeText = (params.get('q') ?? '').trim();
  const nearMe = params.get('near') === 'me';
  const radiusParam = params.get('r');
  const radius: RadiusValue = isRadius(radiusParam) ? radiusParam : DEFAULT_RADIUS;
  const radiusKm = Number(radius);

  const [text, setText] = useState(placeText);
  const [textError, setTextError] = useState<string | undefined>();
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Changes the search in the address bar. A null value removes that part.
  const search = (changes: Record<string, string | null>): void => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    setSelectedId(null);
    setParams(next, { preventScrollReset: true });
  };

  // "?near=me" in the address (from Home, or a reload) starts the position request.
  const geoStatus = geo.state.status;
  const { locate } = geo;
  useEffect(() => {
    if (nearMe && geoStatus === 'idle') locate();
  }, [nearMe, geoStatus, locate]);

  // Area or PIN code. This runs once per submitted search, never as the person types.
  const place = useQuery({
    queryKey: ['geocode', placeText.toLowerCase()],
    queryFn: ({ signal }) => geocode(placeText, signal),
    enabled: !nearMe && placeText.length >= 3,
    staleTime: Infinity,
    retry: false,
  });
  const foundPlace = place.data?.[0];

  const origin = useMemo(() => {
    if (nearMe) return geo.state.status === 'ready' ? geo.state.point : null;
    return foundPlace ? { lat: foundPlace.lat, lng: foundPlace.lng } : null;
  }, [nearMe, geo.state, foundPlace]);

  const pointMode = nearMe || placeText !== '';
  const nearby = useNearbyBranches(origin ? { ...origin, radiusKm } : null);
  const listed = useBranches(pointMode ? undefined : city || undefined);
  const cities = useBranchCities();

  const active = pointMode ? nearby : listed;
  const branches: PublicBranch[] | undefined = pointMode
    ? origin
      ? nearby.data
      : undefined
    : listed.data;
  const waitingForPoint =
    pointMode &&
    !origin &&
    (nearMe ? geoStatus === 'locating' || geoStatus === 'idle' : place.isPending);
  const isLoading =
    waitingForPoint || (branches === undefined && active.isPending && !active.isError);

  const cityOptions = useMemo<ReadonlyArray<SelectOption>>(
    () => [
      { value: ALL_CITIES, label: 'All cities' },
      ...(cities.data ?? []).map((item) => ({
        value: item.city,
        label: `${item.city} (${item.count})`,
      })),
    ],
    [cities.data],
  );

  const mapBranches = useMemo(
    () =>
      (branches ?? []).map((branch) => ({
        id: branch.id,
        name: branch.name,
        location: branch.location,
      })),
    [branches],
  );

  const handleSubmit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const value = text.trim();
    if (value.length < 3) {
      setTextError('Type an area or a 6-digit PIN code.');
      return;
    }
    setTextError(undefined);
    search({ q: value, near: null, city: null });
  };

  const selectOnMap = (id: string): void => {
    setSelectedId(id);
    // Bring the matching card into view in the list.
    document
      .getElementById(`branch-${id}`)
      ?.scrollIntoView({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' });
  };

  const whereLabel = nearMe ? 'you' : foundPlace ? shortPlace(foundPlace.label) : placeText;
  const summary = isLoading
    ? 'Searching'
    : branches === undefined
      ? ''
      : pointMode
        ? `${plural(branches.length)} within ${radiusKm} km of ${whereLabel}`
        : city
          ? `${plural(branches.length)} in ${city}`
          : `All ${plural(branches.length)}`;

  const placeProblem =
    !nearMe && placeText !== '' && !place.isPending
      ? place.isError
        ? place.error instanceof ApiError
          ? place.error.message
          : 'The place search failed. Try again.'
        : !foundPlace
          ? `We could not find “${placeText}”. Try a nearby landmark or the 6-digit PIN code.`
          : null
      : null;

  return (
    <>
      <Reveal delay={0.15}>
        <section aria-label="Search" className="glass-strong rounded-card p-4 shadow-soft sm:p-6">
          <div className="grid gap-4 lg:grid-cols-[auto_minmax(0,1fr)_minmax(0,16rem)] lg:items-start">
            <Button
              size="lg"
              loading={nearMe && geoStatus === 'locating'}
              onClick={() => {
                search({ near: 'me', q: null, city: null });
                locate();
              }}
              leftIcon={<LocateFixed aria-hidden="true" className="size-5" strokeWidth={1.5} />}
              className="h-14"
            >
              Use my location
            </Button>

            <form onSubmit={handleSubmit} noValidate className="flex items-start gap-2">
              <Input
                label="Area or PIN code"
                value={text}
                onChange={(event) => setText(event.currentTarget.value)}
                error={textError}
                inputMode="search"
                enterKeyHint="search"
                autoComplete="postal-code"
                className="min-w-0 flex-1"
              />
              <Button
                type="submit"
                variant="secondary"
                size="lg"
                loading={!nearMe && placeText !== '' && place.isFetching}
                className="h-14 px-4"
                aria-label="Search this area"
              >
                <Search aria-hidden="true" className="size-5" strokeWidth={1.5} />
              </Button>
            </form>

            <Select
              label="City"
              value={pointMode ? '' : city || ALL_CITIES}
              onChange={(value) =>
                search({ city: value === ALL_CITIES ? null : value, q: null, near: null })
              }
              options={cityOptions}
              disabled={cities.isPending}
            />
          </div>

          {pointMode ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
              <ChoiceChips
                label="Search radius"
                options={radiusOptions}
                value={radius}
                onChange={(value) => search({ r: value === DEFAULT_RADIUS ? null : value })}
              />
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  setText('');
                  search({ q: null, near: null, city: null, r: null });
                }}
              >
                Show all branches
              </Button>
            </div>
          ) : null}
        </section>
      </Reveal>

      {nearMe && geo.state.status === 'error' ? (
        <Notice
          tone="warning"
          title={GEOLOCATION_MESSAGES[geo.state.problem].title}
          className="mt-5"
          action={
            geo.state.problem === 'unsupported' ? undefined : (
              <Button variant="secondary" size="sm" onClick={locate}>
                Try again
              </Button>
            )
          }
        >
          {GEOLOCATION_MESSAGES[geo.state.problem].message}
        </Notice>
      ) : null}
      {placeProblem ? (
        <Notice tone="info" title="No place found" className="mt-5">
          {placeProblem}
        </Notice>
      ) : null}

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,26rem)_minmax(0,1fr)] lg:items-start">
        {/* On phones the map comes first; on wide screens it sits on the right and stays in view. */}
        <LazyBranchMap
          branches={mapBranches}
          selectedId={selectedId}
          onSelect={selectOnMap}
          origin={origin}
          radiusKm={origin ? radiusKm : null}
          label="Map of branches. The same branches are in the list on this page."
          className="h-80 shadow-soft sm:h-96 lg:sticky lg:top-28 lg:order-2 lg:h-[calc(100dvh-9rem)] lg:min-h-112"
        />

        <section aria-label="Branches" className="lg:order-1">
          <p aria-live="polite" className="mb-4 min-h-6 text-sm font-medium text-ink-muted">
            {summary}
          </p>

          {isLoading ? (
            <SkeletonGroup label="Loading branches" className="grid gap-4">
              {[0, 1, 2].map((item) => (
                <Skeleton key={item} className="h-52 rounded-card" />
              ))}
            </SkeletonGroup>
          ) : active.isError && branches === undefined && (!pointMode || origin) ? (
            <div className="glass rounded-card">
              <EmptyState
                tone="danger"
                icon={WifiOff}
                title="The branches could not load"
                description="Check your connection and try again."
                action={
                  <Button variant="secondary" onClick={() => void active.refetch()}>
                    Try again
                  </Button>
                }
              />
            </div>
          ) : branches && branches.length > 0 ? (
            <ul className="grid gap-4">
              {branches.map((branch) => (
                <li key={branch.id}>
                  <BranchCard
                    branch={branch}
                    selected={branch.id === selectedId}
                    onShowOnMap={() => setSelectedId(branch.id)}
                  />
                </li>
              ))}
            </ul>
          ) : branches ? (
            <div className="glass rounded-card">
              <EmptyState
                icon={pointMode ? MapPinOff : MapPinned}
                title={pointMode ? `No branch within ${radiusKm} km` : 'No branches here yet'}
                description={
                  pointMode
                    ? 'Try a wider search, or look through every branch.'
                    : 'Branches will be listed here as soon as they open.'
                }
                action={
                  pointMode ? (
                    radiusKm < 30 ? (
                      <Button onClick={() => search({ r: null })}>Search within 30 km</Button>
                    ) : (
                      <Button
                        onClick={() => {
                          setText('');
                          search({ q: null, near: null, city: null, r: null });
                        }}
                      >
                        Show all branches
                      </Button>
                    )
                  ) : undefined
                }
              />
            </div>
          ) : null}
        </section>
      </div>
    </>
  );
}
