// Motion's animation engine: everything the `m` components need to animate, the shared
// highlight that glides between links (`layoutId`) included.
//
// It is loaded on its own, right after the first paint (see motion-preference.tsx), so
// it stays out of the first download.
export { domMax as default } from 'motion/react';
