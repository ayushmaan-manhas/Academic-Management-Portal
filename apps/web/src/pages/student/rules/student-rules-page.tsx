import { ScrollText, WifiOff } from 'lucide-react';
import * as m from 'motion/react-m';
import { Button, Card, EmptyState, Skeleton, SkeletonGroup } from '../../../components/ui/index.ts';
import { LinkedText } from '../../../features/courses/linked-text.tsx';
import { useMyRules } from '../../../features/rules/rule-queries.ts';
import { dateInIst, formatDate } from '../../../lib/dates.ts';
import { useReducedMotion } from '../../../motion/motion-preference.tsx';
import { duration, ease } from '../../../motion/tokens.ts';

// "01", "02", … so the numbers line up down the page.
const twoDigits = (value: number): string => String(value).padStart(2, '0');

// "Rules and regulations" (/student/rules): the rules the teacher has chosen to show,
// in the teacher's order.
export function StudentRulesPage() {
  const rules = useMyRules();
  const reducedMotion = useReducedMotion();

  return (
    <div className="grid gap-6">
      <header>
        <h2 className="font-display text-title font-semibold text-ink">Rules and regulations</h2>
        <p className="mt-1 max-w-2xl text-ink-muted">
          What The Study Shack expects from every student. Parents, please read them with your
          child.
        </p>
        {rules.data?.updatedAt && rules.data.items.length > 0 ? (
          <p className="mt-2 text-sm text-ink-muted">
            Last updated {formatDate(dateInIst(rules.data.updatedAt))}
          </p>
        ) : null}
      </header>

      {rules.isPending ? (
        <SkeletonGroup label="Loading the rules" className="grid max-w-3xl gap-3">
          <Skeleton className="h-24 rounded-card" />
          <Skeleton className="h-24 rounded-card" />
          <Skeleton className="h-24 rounded-card" />
        </SkeletonGroup>
      ) : rules.isError ? (
        <Card padded={false}>
          <EmptyState
            tone="danger"
            icon={WifiOff}
            title="The rules could not load"
            description="Check your connection and try again."
            action={
              <Button variant="secondary" onClick={() => void rules.refetch()}>
                Try again
              </Button>
            }
          />
        </Card>
      ) : rules.data.items.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon={ScrollText}
            title="No rules have been posted yet"
            description="When your teacher posts the academy's rules, you can read them here."
          />
        </Card>
      ) : (
        <ol className="grid max-w-3xl gap-3">
          {rules.data.items.map((rule, index) => (
            <m.li
              key={rule.id}
              className="glass rounded-card p-4 sm:p-5"
              initial={{ opacity: 0, y: reducedMotion ? 0 : 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: duration.base,
                ease: ease.outExpo,
                // The first few arrive one after another; a long list does not keep you waiting.
                delay: Math.min(index, 8) * 0.04,
              }}
            >
              <div className="flex items-start gap-4">
                <span
                  aria-hidden="true"
                  className="w-10 shrink-0 font-display text-2xl leading-8 font-semibold text-aurora"
                >
                  {twoDigits(index + 1)}
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="font-medium break-words text-ink">
                    <span className="sr-only">Rule {index + 1}:</span> {rule.title}
                  </h3>
                  {rule.body ? (
                    <LinkedText
                      text={rule.body}
                      className="mt-1 text-sm break-words text-ink-muted"
                    />
                  ) : null}
                </div>
              </div>
            </m.li>
          ))}
        </ol>
      )}
    </div>
  );
}
