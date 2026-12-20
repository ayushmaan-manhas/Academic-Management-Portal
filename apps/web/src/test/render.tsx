import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, type RenderResult } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createMemoryRouter, RouterProvider, type RouteObject } from 'react-router';
import { ThemeProvider } from '../app/theme/theme-provider.tsx';
import { MotionPreferenceProvider } from '../motion/motion-preference.tsx';
import { mockMatchMedia } from './setup.ts';

// Renders pages for tests inside the providers every page expects: server state
// (TanStack Query, with retries off so a failure shows at once), the theme, the motion
// preference and a router that lives in memory.
//
// Reduced motion is on, as if the device asked for it. Pages then skip their animation
// libraries (GSAP, the 3D scene), which a pretend browser cannot run, and show their
// content straight away. Call this before changing matchMedia yourself.
export function renderRoutes(
  routes: RouteObject[],
  initialPath: string,
): RenderResult & { router: ReturnType<typeof createMemoryRouter> } {
  mockMatchMedia((query) => query.includes('prefers-reduced-motion'));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [initialPath] });

  const Providers = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>
      <ThemeProvider>
        <MotionPreferenceProvider>{children}</MotionPreferenceProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );

  const result = render(<RouterProvider router={router} />, { wrapper: Providers });
  return { ...result, router };
}

export function makeBranch(
  overrides: {
    id?: string;
    name?: string;
    city?: string;
    lat?: number;
    lng?: number;
    distanceKm?: number;
  } = {},
) {
  const name = overrides.name ?? 'Sector 17';
  const city = overrides.city ?? 'Chandigarh';
  return {
    id: overrides.id ?? '64b000000000000000000001',
    slug: `${name}-${city}`.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    name,
    description: '',
    headTeacherName: '',
    timingsText: 'Monday to Saturday, 3 pm to 8 pm',
    address: { line1: 'SCO 101', area: name, city, state: 'Chandigarh', pincode: '160017' },
    location: { lat: overrides.lat ?? 30.7412, lng: overrides.lng ?? 76.7824 },
    phone: '9000000011',
    whatsapp: null,
    email: null,
    photos: [],
    ...(overrides.distanceKm === undefined ? {} : { distanceKm: overrides.distanceKm }),
  };
}
