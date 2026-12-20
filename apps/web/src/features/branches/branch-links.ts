import type { PublicBranch } from '@study-shack/shared';

// The name a branch's title carries on both the list and the branch page. The browser
// pairs the two up and grows the title from the card into the page header (see
// pages/public/centers-layout.tsx). It lives in this small file because the branch
// page's header is in every visitor's first download, and the card is not.
export const branchTitleTransitionName = (id: string): string => `branch-title-${id}`;

// Links that take a visitor from a branch to a map app.

// OpenStreetMap, centred on the branch with a marker on it.
export function openStreetMapHref(branch: Pick<PublicBranch, 'location'>): string {
  const { lat, lng } = branch.location;
  return `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;
}

// Directions to the branch. On a phone this opens the phone's own maps app, which can
// start navigation. Elsewhere it opens OpenStreetMap.
export function directionsHref(branch: Pick<PublicBranch, 'location' | 'name'>): string {
  const { lat, lng } = branch.location;
  const agent = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(agent)) {
    return `https://maps.apple.com/?daddr=${lat},${lng}`;
  }
  if (/Android/.test(agent)) {
    // A "geo:" link is handed to whichever maps app the phone uses.
    return `geo:0,0?q=${lat},${lng}(${encodeURIComponent(`The Study Shack, ${branch.name}`)})`;
  }
  return openStreetMapHref(branch);
}
