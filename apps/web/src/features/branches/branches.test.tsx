import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { formatDistance, formatPhone, telHref, whatsappHref } from '../../lib/format.ts';
import { buildShapes, SHAPE_NAMES } from '../../motion/three/constellation-shapes.ts';
import { CentersPage } from '../../pages/public/centers-page.tsx';
import { mockApi, type ApiMock } from '../../test/api-mock.ts';
import { makeBranch, renderRoutes } from '../../test/render.tsx';
import { DotMap } from './dot-map.tsx';
import type { BranchMapProps } from './map/branch-map.tsx';

// The real map needs WebGL, which the test browser does not have. This stand-in lists
// the pins it was given, which is exactly what the tests need to check.
vi.mock('./map/lazy-map.tsx', () => ({
  LazyBranchMap: ({ branches, origin, radiusKm }: BranchMapProps) => (
    <div data-testid="map">
      <ul aria-label="Pins">
        {branches.map((branch) => (
          <li key={branch.id}>{branch.name}</li>
        ))}
      </ul>
      {origin ? (
        <p>
          ring {origin.lat},{origin.lng} {radiusKm} km
        </p>
      ) : null}
    </div>
  ),
  LazyPinPickerMap: () => null,
}));

const sector17 = makeBranch({ id: '64b000000000000000000001', name: 'Sector 17' });
const sector35 = makeBranch({
  id: '64b000000000000000000002',
  name: 'Sector 35',
  lat: 30.7225,
  lng: 76.7603,
});
const phase7 = makeBranch({
  id: '64b000000000000000000003',
  name: 'Phase 7',
  city: 'Mohali',
  lat: 30.705,
  lng: 76.722,
});
const sector70 = makeBranch({
  id: '64b000000000000000000004',
  name: 'Sector 70',
  city: 'Mohali',
  lat: 30.698,
  lng: 76.713,
});

const CITIES = [
  { city: 'Chandigarh', count: 2 },
  { city: 'Mohali', count: 2 },
];

let api: ApiMock;

beforeEach(() => {
  api = mockApi();
  api.on('GET /branches/cities', { data: CITIES });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const names = (container: HTMLElement): string[] =>
  within(container)
    .getAllByRole('heading', { level: 2 })
    .map((heading) => heading.textContent ?? '');
const pins = (): string[] =>
  within(screen.getByRole('list', { name: 'Pins' }))
    .getAllByRole('listitem')
    .map((item) => item.textContent ?? '');

function openCenters(path: string) {
  return renderRoutes([{ path: '/centers', element: <CentersPage /> }], path);
}

describe('phone numbers and distances', () => {
  it('formats Indian mobile and landline numbers', () => {
    expect(formatPhone('9876543210')).toBe('98765 43210');
    expect(formatPhone('01722700000')).toBe('0172 2700000');
    // Anything unexpected is shown as it is, never mangled.
    expect(formatPhone('12345')).toBe('12345');
  });

  it('builds call and WhatsApp links with the country code', () => {
    expect(telHref('9876543210')).toBe('tel:+919876543210');
    expect(telHref('01722700000')).toBe('tel:01722700000');
    expect(whatsappHref('9876543210')).toBe('https://wa.me/919876543210');
  });

  it('shows short distances in metres and longer ones in kilometres', () => {
    expect(formatDistance(0.02)).toBe('50 m');
    expect(formatDistance(0.4)).toBe('400 m');
    expect(formatDistance(2.44)).toBe('2.4 km');
    expect(formatDistance(12)).toBe('12 km');
  });
});

describe('Find a center', () => {
  it('lists every branch, and the map shows the same pins', async () => {
    api.on('GET /branches?limit=100', { data: [sector17, sector35, phase7, sector70] });
    const { container } = openCenters('/centers');

    expect(await screen.findByText('All 4 branches')).toBeInTheDocument();
    const section = container.querySelector<HTMLElement>('section[aria-label="Branches"]');
    expect(section).not.toBeNull();
    expect(names(section as HTMLElement)).toEqual([
      'Sector 17',
      'Sector 35',
      'Phase 7',
      'Sector 70',
    ]);
    expect(pins()).toEqual(['Sector 17', 'Sector 35', 'Phase 7', 'Sector 70']);
  });

  it('filters by city from the address, and the pins match the list', async () => {
    api.on('GET /branches?limit=100&city=Mohali', { data: [phase7, sector70] });
    const { container } = openCenters('/centers?city=Mohali');

    expect(await screen.findByText('2 branches in Mohali')).toBeInTheDocument();
    const section = container.querySelector<HTMLElement>('section[aria-label="Branches"]');
    expect(names(section as HTMLElement)).toEqual(['Phase 7', 'Sector 70']);
    expect(pins()).toEqual(['Phase 7', 'Sector 70']);
    // The unfiltered list was never asked for.
    expect(api.callsTo('GET /branches?limit=100')).toHaveLength(0);
  });

  it('"near me" sends latitude and longitude under their own names', async () => {
    // The browser hands over latitude and longitude as separate, named fields.
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: {
        getCurrentPosition: (done: PositionCallback) =>
          done({ coords: { latitude: 30.7412, longitude: 76.7824 } } as GeolocationPosition),
      },
    });
    api.on('GET /branches/nearby?lat=30.7412&lng=76.7824&radiusKm=5', {
      data: [
        { ...sector17, distanceKm: 0.05 },
        { ...sector35, distanceKm: 3 },
      ],
    });
    const { container } = openCenters('/centers?near=me&r=5');

    expect(await screen.findByText('2 branches within 5 km of you')).toBeInTheDocument();
    const section = container.querySelector<HTMLElement>('section[aria-label="Branches"]');
    expect(names(section as HTMLElement)).toEqual(['Sector 17', 'Sector 35']);
    expect(within(section as HTMLElement).getByText('50 m')).toBeInTheDocument();
    expect(within(section as HTMLElement).getByText('3 km')).toBeInTheDocument();
    // The map draws the radius ring round the same point.
    expect(screen.getByText('ring 30.7412,76.7824 5 km')).toBeInTheDocument();
  });

  it('explains what to do when location is refused', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      geolocation: {
        getCurrentPosition: (_done: PositionCallback, fail: PositionErrorCallback) =>
          fail({ code: 1, PERMISSION_DENIED: 1, TIMEOUT: 3 } as GeolocationPositionError),
      },
    });
    openCenters('/centers?near=me');

    expect(await screen.findByText('Location is turned off for this site')).toBeInTheDocument();
    expect(api.calls.some((call) => call.path.startsWith('/branches/nearby'))).toBe(false);
  });

  it('asks for at least three characters before searching an area', async () => {
    api.on('GET /branches?limit=100', { data: [sector17] });
    openCenters('/centers');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Area or PIN code'), 'ab');
    await user.click(screen.getByRole('button', { name: 'Search this area' }));

    expect(await screen.findByText('Type an area or a 6-digit PIN code.')).toBeInTheDocument();
    expect(api.calls.some((call) => call.path.startsWith('/geocode'))).toBe(false);
  });

  it('looks an area up once, on submit, then searches around it', async () => {
    api.on('GET /branches?limit=100', { data: [sector17] });
    api.on('GET /geocode?q=Sector%2035', {
      data: [{ label: 'Sector 35, Chandigarh, India', lat: 30.7225, lng: 76.7603 }],
    });
    api.on('GET /branches/nearby?lat=30.7225&lng=76.7603&radiusKm=30', {
      data: [{ ...sector35, distanceKm: 0.3 }],
    });
    openCenters('/centers');
    const user = userEvent.setup();

    await user.type(await screen.findByLabelText('Area or PIN code'), 'Sector 35');
    // Typing alone must not call the place search (Nominatim forbids search-as-you-type).
    expect(api.calls.some((call) => call.path.startsWith('/geocode'))).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Search this area' }));

    expect(
      await screen.findByText('1 branch within 30 km of Sector 35, Chandigarh'),
    ).toBeInTheDocument();
    await waitFor(() => expect(api.callsTo('GET /geocode?q=Sector%2035')).toHaveLength(1));
  });
});

describe('the dot map', () => {
  it('draws one dot per branch and one label per city, with north at the top', () => {
    const { container } = render(<DotMap branches={[sector17, sector35, phase7, sector70]} />);

    const dots = [...container.querySelectorAll('g[transform^="translate"]')];
    expect(dots).toHaveLength(4);
    expect([...container.querySelectorAll('text')].map((label) => label.textContent)).toEqual([
      'Chandigarh',
      'Mohali',
    ]);

    const position = (index: number): { x: number; y: number } => {
      const [x, y] = (
        /translate\(([\d.]+) ([\d.]+)\)/.exec(dots[index]?.getAttribute('transform') ?? '') ?? []
      )
        .slice(1)
        .map(Number);
      return { x: x ?? NaN, y: y ?? NaN };
    };
    // Sector 17 is north and east of Sector 70: higher on the picture, further right.
    expect(position(0).y).toBeLessThan(position(3).y);
    expect(position(0).x).toBeGreaterThan(position(3).x);
  });

  it('stacks the names of cities that end up close together, so none hides another', () => {
    // A branch 200 km away makes the picture zoom out, which pushes the three
    // neighbouring cities onto almost the same spot.
    const sector11 = makeBranch({
      id: '64b000000000000000000005',
      name: 'Sector 11',
      city: 'Panchkula',
      lat: 30.6862,
      lng: 76.853,
    });
    const mamun = makeBranch({
      id: '64b000000000000000000006',
      name: 'Mamun',
      city: 'Pathankot',
      lat: 32.289,
      lng: 75.703,
    });
    const { container } = render(
      <DotMap branches={[sector17, sector35, phase7, sector70, sector11, mamun]} />,
    );

    const labels = [...container.querySelectorAll('text')].map((label) => ({
      name: label.textContent,
      x: Number(label.getAttribute('x')),
      y: Number(label.getAttribute('y')),
    }));
    expect(labels.map((label) => label.name)).toEqual([
      'Chandigarh',
      'Mohali',
      'Panchkula',
      'Pathankot',
    ]);
    // Every name is inside the picture, and no two share a line in the same place.
    for (const label of labels) {
      expect(label.y).toBeGreaterThanOrEqual(16);
      expect(label.y).toBeLessThanOrEqual(260);
    }
    for (const [index, first] of labels.entries()) {
      for (const second of labels.slice(index + 1)) {
        const overlap = Math.abs(first.x - second.x) < 96 && Math.abs(first.y - second.y) < 14;
        expect(overlap).toBe(false);
      }
    }
  });

  it('draws nothing when there are no branches', () => {
    const { container } = render(<DotMap branches={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('the 3D hero shapes', () => {
  it('gives every shape the same number of points, all inside the frame', () => {
    const shapes = buildShapes(600);
    for (const name of SHAPE_NAMES) {
      const points = shapes[name];
      expect(points).toHaveLength(600 * 3);
      for (let i = 0; i < points.length; i += 3) {
        expect(Number.isFinite(points[i])).toBe(true);
        expect(Math.abs(points[i] as number)).toBeLessThan(1.8);
        expect(Math.abs(points[i + 1] as number)).toBeLessThan(1.5);
        expect(Math.abs(points[i + 2] as number)).toBeLessThan(0.8);
      }
    }
  });

  it('builds the same shapes every time, and different shapes from each other', () => {
    const first = buildShapes(300);
    const second = buildShapes(300);
    expect([...first.pi]).toEqual([...second.pi]);
    expect([...first.pi]).not.toEqual([...first.atom]);
  });
});
