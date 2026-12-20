import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LazyMount } from './lazy-mount.tsx';

// A stand-in for IntersectionObserver that the test fires by hand.
let report: ((isIntersecting: boolean) => void) | null = null;
let options: IntersectionObserverInit | undefined;
let disconnected = 0;

class ManualObserver {
  constructor(callback: IntersectionObserverCallback, init?: IntersectionObserverInit) {
    options = init;
    report = (isIntersecting) =>
      callback(
        [{ isIntersecting } as IntersectionObserverEntry],
        this as unknown as IntersectionObserver,
      );
  }
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {
    disconnected += 1;
  }
  takeRecords(): [] {
    return [];
  }
}

beforeEach(() => {
  report = null;
  options = undefined;
  disconnected = 0;
  vi.stubGlobal('IntersectionObserver', ManualObserver);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('LazyMount', () => {
  it('holds the space, with its id, until the content is near the screen', () => {
    const { container } = render(
      <LazyMount id="faq" minHeight={560} margin={300}>
        <p>the questions</p>
      </LazyMount>,
    );

    const holder = container.querySelector('#faq');
    expect(holder).toHaveStyle({ minHeight: '560px' });
    expect(screen.queryByText('the questions')).not.toBeInTheDocument();
    // It starts building a little before the content scrolls into view.
    expect(options?.rootMargin).toBe('300px 0px');

    act(() => report?.(false));
    expect(screen.queryByText('the questions')).not.toBeInTheDocument();
  });

  it('builds the content once it comes near, and then keeps it', () => {
    const { container } = render(
      <LazyMount id="faq" minHeight={560}>
        <p>the questions</p>
      </LazyMount>,
    );

    act(() => report?.(true));

    expect(screen.getByText('the questions')).toBeInTheDocument();
    // The held-open height is gone, so the content sets its own height, and nothing is
    // watched any more: scrolling away does not take the content down again.
    expect(container.querySelector<HTMLElement>('#faq')?.style.minHeight).toBe('');
    expect(disconnected).toBeGreaterThan(0);
  });
});
