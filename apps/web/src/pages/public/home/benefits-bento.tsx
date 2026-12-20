import type { ReactNode } from 'react';
import { Card, Container } from '../../../components/ui/index.ts';
import { studentBenefits, type StudentBenefit } from '../../../content/home.ts';
import { cn } from '../../../lib/cn.ts';
import { Reveal } from '../../../motion/reveal.tsx';
import { SectionHeading } from '../shared/section-heading.tsx';
import {
  AttendancePreview,
  FeePreview,
  MaterialPreview,
  NotificationPreview,
} from './portal-previews.tsx';

const previews: Record<StudentBenefit['id'], ReactNode> = {
  attendance: <AttendancePreview />,
  fees: <FeePreview />,
  material: <MaterialPreview />,
  notifications: <NotificationPreview />,
};

// Where each tile sits in the grid. A "bento" grid is one whose tiles have different
// sizes, like the compartments of a lunch box.
const spans: Record<StudentBenefit['id'], string> = {
  attendance: 'lg:row-span-2',
  fees: '',
  material: '',
  notifications: 'md:col-span-2',
};

// What students get: four tiles, each with a small moving preview of the portal.
export function BenefitsBento({ className }: { className?: string }) {
  return (
    <section aria-labelledby="benefits-title" className={className}>
      <Container>
        <SectionHeading
          id="benefits-title"
          eyebrow="The student portal"
          title="Everything a student needs, in one place."
          lead="Every student gets a login, and parents use the same one. This is what is waiting inside."
        />

        <div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {studentBenefits.map((benefit, index) => (
            <Reveal key={benefit.id} delay={index * 0.06} className={spans[benefit.id]}>
              <Card spotlight className="h-full">
                <div className="flex h-full flex-col gap-6">
                  <div>
                    <h3 className="font-display text-heading font-medium text-ink">
                      {benefit.title}
                    </h3>
                    <p className="mt-2 leading-7 text-ink-muted">{benefit.text}</p>
                  </div>
                  <div className={cn('mt-auto', benefit.id === 'attendance' && 'my-auto')}>
                    {previews[benefit.id]}
                  </div>
                </div>
              </Card>
            </Reveal>
          ))}
        </div>
      </Container>
    </section>
  );
}
