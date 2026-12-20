// Motion tokens for the Motion library. They mirror the CSS tokens in styles/theme.css.
// Durations are in seconds here, because that is what Motion expects.

export const duration = {
  fast: 0.15,
  base: 0.22,
  slow: 0.3,
  // Cinematic reveals on the public pages may run longer than portal motion.
  reveal: 0.7,
} as const;

export const ease: { outExpo: [number, number, number, number] } = {
  outExpo: [0.16, 1, 0.3, 1],
};

// Springs give motion a physical feel: it overshoots a little and settles.
export const spring = {
  press: { type: 'spring', stiffness: 520, damping: 28 },
  glide: { type: 'spring', stiffness: 420, damping: 36 },
  soft: { type: 'spring', stiffness: 160, damping: 20 },
} as const;
