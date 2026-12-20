import type { BranchDetail } from '@study-shack/shared';

// A branch page opened directly (a shared link, a search result) cannot show the branch's
// name until it has the branch. So index.html asks the API for it at once, while the
// app's code is still downloading, and leaves the answer on `window` for this file to
// pick up. Without that, the request would start only after all the code had arrived.
interface EarlyBranch {
  slug: string;
  // The API's answer as it came (`{ data }`), or null when the request failed.
  answer: Promise<unknown>;
  // The same answer, put here by index.html the moment it arrives, so that it can be
  // read without waiting.
  body?: unknown;
}

declare global {
  interface Window {
    __earlyBranch?: EarlyBranch;
  }
}

function isAnswerFor(body: unknown, slug: string): body is { data: BranchDetail } {
  if (typeof body !== 'object' || body === null || !('data' in body)) return false;
  const { data } = body;
  return typeof data === 'object' && data !== null && 'slug' in data && data.slug === slug;
}

// The early answer, if it is already here when the app starts. The app puts it into the
// query cache before the first render (app/providers.tsx), so a branch page opened
// directly shows its header in its very first frame, with no skeleton in between.
// Gives null when the answer has not arrived yet; takeEarlyBranch() then waits for it.
export function readEarlyBranch(): BranchDetail | null {
  const early = window.__earlyBranch;
  if (!early || !isAnswerFor(early.body, early.slug)) return null;
  delete window.__earlyBranch;
  return early.body.data;
}

// Hands over the early answer for this branch, and only once: a later visit to the same
// page must ask again. Gives null when there is no early answer or it failed; the caller
// then asks the API in the usual way, which also produces the proper error.
export async function takeEarlyBranch(slug: string): Promise<BranchDetail | null> {
  const early = window.__earlyBranch;
  if (!early) return null;
  delete window.__earlyBranch;
  if (early.slug !== slug) return null;

  const body = await early.answer;
  return isAnswerFor(body, slug) ? body.data : null;
}
