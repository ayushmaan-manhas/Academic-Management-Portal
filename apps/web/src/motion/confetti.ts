// A short burst of confetti in the academy's colours, for the few moments worth
// celebrating: a registration sent, a payment verified.
//
// The library is fetched only when a burst is asked for, so no page pays for it up
// front. Callers must not call this under reduced motion (see useReducedMotion).
export async function celebrate(): Promise<void> {
  const { default: confetti } = await import('canvas-confetti');
  // The colours come from the theme's tokens, so the burst matches both themes.
  const styles = getComputedStyle(document.documentElement);
  const colors = ['--color-brand', '--color-aurora-to', '--color-leaf']
    .map((token) => styles.getPropertyValue(token).trim())
    .filter((color) => color.startsWith('#'));

  const burst = (originX: number, angle: number): void => {
    void confetti({
      particleCount: 60,
      spread: 70,
      startVelocity: 42,
      angle,
      origin: { x: originX, y: 0.7 },
      // The library's own guard, in case a caller forgets the rule above.
      disableForReducedMotion: true,
      ...(colors.length > 0 ? { colors } : {}),
    });
  };
  burst(0.15, 60);
  burst(0.85, 120);
}
