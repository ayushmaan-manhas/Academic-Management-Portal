import { afterEach, describe, expect, it } from 'vitest';
import { makeBranch } from '../../test/render.tsx';
import { readEarlyBranch, takeEarlyBranch } from './early-branch.ts';

const sector17 = { ...makeBranch({ name: 'Sector 17' }), courses: [] };

afterEach(() => {
  delete window.__earlyBranch;
});

describe('the branch that index.html asks for early', () => {
  it('is handed over once, to the page it was asked for', async () => {
    window.__earlyBranch = { slug: sector17.slug, answer: Promise.resolve({ data: sector17 }) };

    expect(await takeEarlyBranch(sector17.slug)).toEqual(sector17);
    // A second visit must ask the API again.
    expect(await takeEarlyBranch(sector17.slug)).toBeNull();
  });

  it('is not used for another branch', async () => {
    window.__earlyBranch = { slug: sector17.slug, answer: Promise.resolve({ data: sector17 }) };

    expect(await takeEarlyBranch('phase-7-mohali')).toBeNull();
    expect(window.__earlyBranch).toBeUndefined();
  });

  it('gives nothing when the early request failed, so the page asks in the usual way', async () => {
    window.__earlyBranch = { slug: sector17.slug, answer: Promise.resolve(null) };
    expect(await takeEarlyBranch(sector17.slug)).toBeNull();

    window.__earlyBranch = {
      slug: sector17.slug,
      answer: Promise.resolve({ error: { code: 'NOT_FOUND', message: 'No such branch' } }),
    };
    expect(await takeEarlyBranch(sector17.slug)).toBeNull();
  });

  it('gives nothing when nothing was asked for', async () => {
    expect(await takeEarlyBranch(sector17.slug)).toBeNull();
  });

  it('can be read without waiting once the answer has arrived', () => {
    window.__earlyBranch = {
      slug: sector17.slug,
      answer: Promise.resolve({ data: sector17 }),
      body: { data: sector17 },
    };

    expect(readEarlyBranch()).toEqual(sector17);
    // It is used once: the page's own request must not get it a second time.
    expect(window.__earlyBranch).toBeUndefined();
  });

  it('is left for the page to wait for when the answer has not arrived yet', async () => {
    window.__earlyBranch = { slug: sector17.slug, answer: Promise.resolve({ data: sector17 }) };

    expect(readEarlyBranch()).toBeNull();
    expect(await takeEarlyBranch(sector17.slug)).toEqual(sector17);
  });
});
