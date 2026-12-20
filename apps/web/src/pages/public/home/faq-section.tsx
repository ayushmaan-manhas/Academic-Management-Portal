import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router';
import { Accordion, Container } from '../../../components/ui/index.ts';
import { faqs } from '../../../content/home.ts';
import { Reveal } from '../../../motion/reveal.tsx';
import { SectionHeading } from '../shared/section-heading.tsx';

// Frequently asked questions. Other pages link straight to it with "/#faq", as the
// Contact page does; the id is on the wrapper in home-sections.tsx.
export function FaqSection({ className }: { className?: string }) {
  return (
    <section aria-labelledby="faq-title" className={className}>
      <Container className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr]">
        <div>
          <SectionHeading
            id="faq-title"
            eyebrow="Questions"
            title="Asked often, answered here."
            lead="Something else on your mind? We reply to every message."
          />
          <Reveal delay={0.15}>
            <Link
              to="/contact"
              className="mt-5 inline-flex items-center gap-2 rounded-full font-medium text-brand underline-offset-4 hover:underline"
            >
              Ask us a question
              <ArrowRight aria-hidden="true" className="size-4" strokeWidth={1.5} />
            </Link>
          </Reveal>
        </div>
        <Reveal>
          <Accordion
            items={faqs.map((faq) => ({
              id: faq.id,
              title: faq.question,
              content: <p className="leading-7 text-ink-muted">{faq.answer}</p>,
            }))}
            defaultOpenId={faqs[0]?.id}
          />
        </Reveal>
      </Container>
    </section>
  );
}
