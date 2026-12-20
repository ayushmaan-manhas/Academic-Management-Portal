import type { RefObject } from 'react';
import { gsap, SplitText, useGSAP } from './register.ts';

interface SplitEffectProps {
  target: RefObject<HTMLElement | null>;
  // Called once the text is split and hidden, ready to animate.
  onReady: () => void;
}

// Lazy-loaded part of SplitHeadline. It splits the heading into lines and words,
// and slides each word up from behind a mask when the heading scrolls into view.
export default function SplitEffect({ target, onReady }: SplitEffectProps) {
  // useGSAP reverts everything made inside it when the component unmounts.
  useGSAP(() => {
    const element = target.current;
    if (!element) return;

    SplitText.create(element, {
      type: 'lines,words',
      mask: 'lines',
      // SplitHeadline handles screen readers itself, with a hidden plain copy of the text.
      aria: 'none',
      // Re-split when fonts finish loading or the width changes, so lines stay correct.
      autoSplit: true,
      // GSAP wants the animation returned from onSplit, so it can redo it after a re-split.
      // A GSAP tween has a .then method, which is why the lint rule mistakes it for a promise.
      // eslint-disable-next-line @typescript-eslint/no-misused-promises
      onSplit(self) {
        onReady();
        return gsap.from(self.words, {
          yPercent: 110,
          opacity: 0,
          duration: 0.9,
          ease: 'power4.out',
          stagger: 0.045,
          scrollTrigger: { trigger: element, start: 'top 90%', once: true },
        });
      },
    });
  });

  return null;
}
