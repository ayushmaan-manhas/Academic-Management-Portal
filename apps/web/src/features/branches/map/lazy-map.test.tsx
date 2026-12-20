import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LazyBranchMap } from './lazy-map.tsx';

// The real map needs WebGL, which the test browser does not have.
vi.mock('./branch-map.tsx', () => ({
  default: ({ label, focusOnLoad }: { label: string; focusOnLoad?: boolean }) => (
    <div data-testid="live-map" data-focus={String(focusOnLoad)}>
      {label}
    </div>
  ),
}));

const branches = [
  { id: 'a', name: 'Sector 17', location: { lat: 30.7412, lng: 76.7824 } },
  { id: 'b', name: 'Phase 7', location: { lat: 30.7046, lng: 76.7179 } },
  { id: 'c', name: 'Mamun', location: { lat: 32.2643, lng: 75.6421 } },
];

// The test browser's IntersectionObserver never reports anything. This one says at once
// that whatever it watches is on the screen.
function mapIsOnScreen(): void {
  class SeesEverything {
    constructor(private readonly report: IntersectionObserverCallback) {}
    observe(element: Element): void {
      this.report(
        [{ isIntersecting: true, target: element } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      );
    }
    disconnect(): void {}
    unobserve(): void {}
  }
  vi.stubGlobal('IntersectionObserver', SeesEverything);
  // The page has finished loading, and the browser is idle straight away.
  vi.stubGlobal('requestIdleCallback', (task: () => void) => {
    task();
    return 1;
  });
  vi.stubGlobal('cancelIdleCallback', () => undefined);
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the map on a public page', () => {
  it('shows a preview of the branches first, and does not start the map', async () => {
    mapIsOnScreen();
    render(<LazyBranchMap branches={branches} label="Map of branches" />);

    expect(screen.getByRole('region', { name: 'Map of branches' })).toBeInTheDocument();
    expect(screen.getAllByTestId('map-preview-dot')).toHaveLength(3);
    expect(screen.getByRole('button', { name: 'Open the map' })).toBeInTheDocument();

    // Nothing has been touched, so the map stays away however long the page sits there.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByTestId('live-map')).not.toBeInTheDocument();
  });

  it('starts the map the first time the visitor does anything', async () => {
    mapIsOnScreen();
    render(<LazyBranchMap branches={branches} label="Map of branches" />);

    fireEvent.scroll(window);

    const map = await screen.findByTestId('live-map');
    expect(map).toHaveTextContent('Map of branches');
    // Nobody pressed the button, so the map does not pull the focus to itself.
    expect(map).toHaveAttribute('data-focus', 'false');
    expect(screen.queryByRole('button', { name: 'Open the map' })).not.toBeInTheDocument();
  });

  it('waits until the map is near the screen', async () => {
    // The usual test IntersectionObserver: the map is never near the screen.
    render(<LazyBranchMap branches={branches} label="Map of branches" />);

    fireEvent.scroll(window);

    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByTestId('live-map')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open the map' })).toBeInTheDocument();
  });

  it('starts at once when the button is pressed, and hands the map the focus', async () => {
    const user = userEvent.setup();
    render(<LazyBranchMap branches={branches} label="Map of branches" />);

    await user.click(screen.getByRole('button', { name: 'Open the map' }));

    expect(await screen.findByTestId('live-map')).toHaveAttribute('data-focus', 'true');
  });

  it('puts a single branch in the middle of the preview', () => {
    render(<LazyBranchMap branches={branches.slice(0, 1)} label="Map of one branch" />);

    const [dot] = screen.getAllByTestId('map-preview-dot');
    expect(dot).toHaveStyle({ left: '50%', top: '50%' });
  });
});
