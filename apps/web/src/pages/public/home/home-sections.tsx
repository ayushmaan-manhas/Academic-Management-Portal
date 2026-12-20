import { LazyMount } from '../../../motion/lazy-mount.tsx';
import { AppTeaser } from './app-teaser.tsx';
import { BenefitsBento } from './benefits-bento.tsx';
import { BranchesTeaser } from './branches-teaser.tsx';
import { CoursesExplorer } from './courses-explorer.tsx';
import { FaqSection } from './faq-section.tsx';
import { FinalCta } from './final-cta.tsx';
import { HowItWorks } from './how-it-works.tsx';
import { MarqueeStrip } from './marquee-strip.tsx';
import { StatsBand } from './stats-band.tsx';
import { Testimonials } from './testimonials.tsx';

const gap = 'mt-24 sm:mt-32';

// Everything on the Home page below the hero. It is one lazy download, fetched after
// the hero is on screen, so the first view of the site stays light.
//
// The first two sections sit right under the hero and are built at once. Each of the
// others is built as the visitor scrolls towards it (see LazyMount): building all ten
// in one go froze a mid-range phone for over a second. The heights are estimates that
// hold each section's place until it is built.
export default function HomeSections() {
  return (
    <>
      <MarqueeStrip />
      <StatsBand className="mt-16" />
      <LazyMount minHeight={900} className={gap}>
        <BenefitsBento />
      </LazyMount>
      <LazyMount minHeight={720} className={gap}>
        <HowItWorks />
      </LazyMount>
      <LazyMount minHeight={520} className={gap}>
        <CoursesExplorer />
      </LazyMount>
      <LazyMount minHeight={620} className={gap}>
        <BranchesTeaser />
      </LazyMount>
      <LazyMount minHeight={520} className={gap}>
        <Testimonials />
      </LazyMount>
      <LazyMount minHeight={620} className={gap}>
        <AppTeaser />
      </LazyMount>
      {/* "/#faq" lands here, built or not. */}
      <LazyMount id="faq" minHeight={560} className={`${gap} scroll-mt-28`}>
        <FaqSection />
      </LazyMount>
      <LazyMount minHeight={420} className={gap}>
        <FinalCta />
      </LazyMount>
    </>
  );
}
