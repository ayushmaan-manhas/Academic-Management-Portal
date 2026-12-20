// Everything below the heading of Find a center, and below the header of a branch page,
// loads as one chunk. Moving between the two shares an element (the branch's name), and
// that works best when the page being opened has nothing left to download.
//
// The headings themselves (centers-page.tsx, branch-page.tsx) and centers-layout.tsx
// are small and come with the first download.
export { BranchDetails } from './centers/branch-details.tsx';
export { CentersBody } from './centers/centers-body.tsx';
