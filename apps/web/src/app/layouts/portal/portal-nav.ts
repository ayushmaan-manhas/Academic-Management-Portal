import type { LucideIcon } from 'lucide-react';

// One destination in a portal's navigation. The student and admin portals each
// pass their own list to PortalLayout.
export interface PortalNavItem {
  to: string;
  label: string;
  // A shorter name for the tab bar on phones, where a long label would be cut off.
  shortLabel?: string;
  icon: LucideIcon;
  // A count to show beside the item, e.g. unread notifications. Hidden when 0 or missing.
  badge?: number;
  // Match the path exactly. Needed for a portal's home page.
  end?: boolean;
}

export interface PortalUser {
  name: string;
  // Shown under the name, e.g. "Student" or "Admin".
  role: string;
  photoUrl?: string;
}
