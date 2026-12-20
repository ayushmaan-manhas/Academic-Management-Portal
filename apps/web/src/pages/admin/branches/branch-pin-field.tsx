import { MapPin, Search, Wand2 } from 'lucide-react';
import { useState } from 'react';
import type { GeocodeResult, LatLng } from '@study-shack/shared';
import { Button, Input, Notice } from '../../../components/ui/index.ts';
import { geocode } from '../../../features/branches/branch-queries.ts';
import { LazyPinPickerMap } from '../../../features/branches/map/lazy-map.tsx';
import { ApiError } from '../../../lib/api-client.ts';

interface BranchPinFieldProps {
  value: LatLng | null;
  onChange: (point: LatLng) => void;
  // The address typed into the form above, for "Use the address above".
  getAddressText: () => string;
  error?: string | undefined;
}

type SearchState =
  | { status: 'idle' }
  | { status: 'searching' }
  | { status: 'done'; results: GeocodeResult[]; text: string }
  | { status: 'error'; message: string };

// Where the branch is on the map.
//
// The admin can click the map to drop the pin, drag the pin, or search for the address.
// Searching for an address is called "geocoding": text goes in, coordinates come out.
// Ours is done by Nominatim, the free OpenStreetMap search, through our own server.
// Its rules allow one request a second and no search-as-you-type, so the search runs
// only when the button is pressed.
export function BranchPinField({ value, onChange, getAddressText, error }: BranchPinFieldProps) {
  const [text, setText] = useState('');
  const [search, setSearch] = useState<SearchState>({ status: 'idle' });

  const run = async (query: string): Promise<void> => {
    const trimmed = query.trim();
    if (trimmed.length < 3) {
      setSearch({ status: 'error', message: 'Type at least 3 characters to search.' });
      return;
    }
    setSearch({ status: 'searching' });
    try {
      const results = await geocode(trimmed);
      setSearch({ status: 'done', results, text: trimmed });
      // One clear match: put the pin there straight away. It can still be dragged.
      const only = results.length === 1 ? results[0] : undefined;
      if (only) onChange({ lat: only.lat, lng: only.lng });
    } catch (problem) {
      setSearch({
        status: 'error',
        message:
          problem instanceof ApiError ? problem.message : 'The place search failed. Try again.',
      });
    }
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-start gap-2">
        <Input
          label="Search for the address"
          value={text}
          onChange={(event) => setText(event.currentTarget.value)}
          // This field sits inside the branch form, so Enter must search, not save.
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              void run(text);
            }
          }}
          inputMode="search"
          enterKeyHint="search"
          className="min-w-0 flex-1 basis-64"
        />
        <Button
          variant="secondary"
          className="h-14"
          loading={search.status === 'searching'}
          onClick={() => void run(text)}
          leftIcon={<Search aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Search
        </Button>
        <Button
          variant="ghost"
          className="h-14"
          disabled={search.status === 'searching'}
          onClick={() => {
            const address = getAddressText();
            setText(address);
            void run(address);
          }}
          leftIcon={<Wand2 aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Use the address above
        </Button>
      </div>

      {search.status === 'error' ? <Notice tone="danger">{search.message}</Notice> : null}
      {search.status === 'done' && search.results.length === 0 ? (
        <Notice tone="warning" title={`Nothing found for “${search.text}”`}>
          Try just the area and city, or the PIN code. You can also click the map to place the pin
          yourself.
        </Notice>
      ) : null}
      {search.status === 'done' && search.results.length > 1 ? (
        <div>
          <p className="text-sm text-ink-muted">Choose the right place:</p>
          <ul className="mt-2 grid gap-2">
            {search.results.map((result) => (
              <li key={`${result.lat},${result.lng}`}>
                <button
                  type="button"
                  onClick={() => onChange({ lat: result.lat, lng: result.lng })}
                  className="glass flex w-full items-start gap-3 rounded-control px-4 py-3 text-left text-sm text-ink transition-colors duration-150 hover:border-brand"
                >
                  <MapPin
                    aria-hidden="true"
                    className="mt-0.5 size-4 shrink-0 text-brand"
                    strokeWidth={1.5}
                  />
                  {result.label}
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      <LazyPinPickerMap
        value={value}
        onChange={onChange}
        label="Map for placing the branch. Click to drop the pin, or drag it."
        className="h-80 sm:h-[26rem]"
      />

      <p aria-live="polite" className="text-sm text-ink-muted">
        {value ? (
          <>
            Pin at latitude <span className="font-medium text-ink">{value.lat.toFixed(6)}</span>,
            longitude <span className="font-medium text-ink">{value.lng.toFixed(6)}</span>. Drag it
            to fine-tune.
          </>
        ) : (
          'No pin yet. Click the map where the branch is, or search for its address.'
        )}
      </p>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
