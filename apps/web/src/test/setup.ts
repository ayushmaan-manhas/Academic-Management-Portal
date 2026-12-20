import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// How long `findBy…` and `waitFor` wait for something to show. The usual one second is
// too short when every test file runs at once on a busy machine, or on a small CI
// runner: a page loaded with lazy() can take longer than that the first time. A longer
// limit costs nothing when a test passes; it only makes a real failure slower to report.
configure({ asyncUtilTimeout: 5000 });

// jsdom is a pretend browser, and it leaves out a few things real browsers have.
// These stand-ins let components that use them render in tests.

// Media queries: tests answer "no" to all of them unless they say otherwise.
export function mockMatchMedia(matches: (query: string) => boolean = () => false): void {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: matches(query),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}
mockMatchMedia();

Element.prototype.scrollIntoView = vi.fn();

class ObserverStub {
  observe(): void {}
  unobserve(): void {}
  disconnect(): void {}
  takeRecords(): [] {
    return [];
  }
}
// Set directly, not with vi.stubGlobal: tests call vi.unstubAllGlobals() to undo their
// own stand-ins (such as fetch), and that must not take these away.
globalThis.IntersectionObserver = ObserverStub as unknown as typeof IntersectionObserver;
globalThis.ResizeObserver = ObserverStub;

// jsdom has the <dialog> element but not showModal() and close().
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute('open');
  this.dispatchEvent(new Event('close'));
};

// jsdom cannot make object URLs, the "blob:" addresses that PrivateImage shows a
// fetched picture from. Each call gets its own address, as in a browser.
let objectUrls = 0;
URL.createObjectURL = () => `blob:test-${++objectUrls}`;
URL.revokeObjectURL = () => undefined;

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.reduceMotion;
  mockMatchMedia();
});
