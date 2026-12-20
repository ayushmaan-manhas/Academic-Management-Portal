import { BellRing, CalendarRange, ListChecks, ShieldCheck } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { ButtonLink, Tabs } from '../../../components/ui/index.ts';
import { useWaitingPaymentCount } from '../../../features/fees/fee-queries.ts';
import { DuesTab } from './dues-tab.tsx';
import { MonthsTab } from './months-tab.tsx';
import { VerifyTab } from './verify-tab.tsx';

type TabId = 'dues' | 'verify' | 'months';
const isTab = (value: string | null): value is TabId =>
  value === 'dues' || value === 'verify' || value === 'months';

// Fees for the admin: every fee asked for, the payments waiting to be checked, and
// the months side by side. The open tab is kept in the address ("?tab=verify"), which
// is also where the "payment submitted" notification points.
export function AdminFeesPage() {
  const [params, setParams] = useSearchParams();
  const waiting = useWaitingPaymentCount();
  const asked = params.get('tab');
  const tab: TabId = isTab(asked) ? asked : 'dues';

  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-title font-semibold text-ink">Fees</h2>
          <p className="mt-1 max-w-2xl text-ink-muted">
            Students pay by UPI and report the transaction ID. You check it against your bank and
            verify it here; cash you record yourself.
          </p>
        </div>
        <ButtonLink
          to="/admin/fees/remind"
          leftIcon={<BellRing aria-hidden="true" className="size-5" strokeWidth={1.5} />}
        >
          Send a fee reminder
        </ButtonLink>
      </header>

      <Tabs
        label="Fees"
        value={tab}
        onChange={(id) => setParams(id === 'dues' ? {} : { tab: id }, { replace: true })}
        tabs={[
          {
            id: 'dues',
            label: 'All fees',
            icon: <ListChecks aria-hidden="true" className="size-4" strokeWidth={1.5} />,
            content: <DuesTab />,
          },
          {
            id: 'verify',
            label: waiting > 0 ? `To verify (${waiting})` : 'To verify',
            icon: <ShieldCheck aria-hidden="true" className="size-4" strokeWidth={1.5} />,
            content: <VerifyTab />,
          },
          {
            id: 'months',
            label: 'Month by month',
            icon: <CalendarRange aria-hidden="true" className="size-4" strokeWidth={1.5} />,
            content: <MonthsTab />,
          },
        ]}
      />
    </div>
  );
}
