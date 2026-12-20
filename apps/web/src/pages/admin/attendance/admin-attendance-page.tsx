import { CalendarCheck2, ChartNoAxesColumn } from 'lucide-react';
import { useSearchParams } from 'react-router';
import { Tabs } from '../../../components/ui/index.ts';
import { MarkTab } from './mark-tab.tsx';
import { ReportsTab } from './reports-tab.tsx';

type TabId = 'mark' | 'reports';

// Attendance for the admin: mark a class for a day, and read the reports. The open
// tab is kept in the address ("?tab=reports").
export function AdminAttendancePage() {
  const [params, setParams] = useSearchParams();
  const tab: TabId = params.get('tab') === 'reports' ? 'reports' : 'mark';

  return (
    <div className="grid gap-6">
      <header>
        <h2 className="font-display text-title font-semibold text-ink">Attendance</h2>
        <p className="mt-1 max-w-2xl text-ink-muted">
          Mark each class once a day. Everyone starts as present, so you only change the students
          who were absent, late or excused.
        </p>
      </header>

      <Tabs
        label="Attendance"
        value={tab}
        onChange={(id) => setParams(id === 'reports' ? { tab: 'reports' } : {}, { replace: true })}
        tabs={[
          {
            id: 'mark',
            label: 'Mark a day',
            icon: <CalendarCheck2 aria-hidden="true" className="size-4" strokeWidth={1.5} />,
            content: <MarkTab />,
          },
          {
            id: 'reports',
            label: 'Reports',
            icon: <ChartNoAxesColumn aria-hidden="true" className="size-4" strokeWidth={1.5} />,
            content: <ReportsTab />,
          },
        ]}
      />
    </div>
  );
}
