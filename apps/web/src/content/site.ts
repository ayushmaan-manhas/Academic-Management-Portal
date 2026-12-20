// Text and links shared by the public header and footer.
// PLACEHOLDER marks text that stands in until the academy supplies the real wording.

export const site = {
  name: 'The Study Shack',
  // The academy's own tagline, confirmed by the user on 2026-12-07.
  tagline: 'An extra step to a brighter future',
  // PLACEHOLDER: a short description for the footer and search engines.
  blurb:
    'Tuition classes across our branches, with attendance, study material and fees in one place.',
} as const;

export interface NavLinkItem {
  to: string;
  label: string;
  // Match the path exactly. Needed for "/", which would otherwise match every page.
  end?: boolean;
}

export const publicNav: ReadonlyArray<NavLinkItem> = [
  { to: '/', label: 'Home', end: true },
  { to: '/about', label: 'About us' },
  { to: '/centers', label: 'Find a center' },
  { to: '/book', label: 'Book a visit' },
  { to: '/contact', label: 'Contact us' },
];

export const accountNav = {
  signIn: { to: '/sign-in', label: 'Sign in' },
  register: { to: '/register', label: 'Register' },
} as const;
