// The design system. Screens import their controls from here, never from the browser's defaults.
export { toast } from 'sonner';
export { Accordion, type AccordionItem } from './accordion.tsx';
export { Avatar } from './avatar.tsx';
export { Badge, type BadgeTone } from './badge.tsx';
export { Button, ButtonLink, buttonClasses } from './button.tsx';
export { Card } from './card.tsx';
export { Checkbox } from './checkbox.tsx';
export { ChoiceChips, type ChipOption } from './choice-chips.tsx';
// Combobox is left out on purpose: it brings the cmdk library (about 15 KB gzip), and only
// portal screens use it. Import it from './combobox.tsx' on the pages that need it.
export { Container } from './container.tsx';
export { DataTable, type Column, type RowSelection } from './data-table.tsx';
export { DatePicker } from './date-picker.tsx';
export { EmptyState } from './empty-state.tsx';
export { Input } from './input.tsx';
export { Logo, LogoMark } from './logo.tsx';
export { MoneyInput } from './money-input.tsx';
export { Dialog, Drawer } from './modal.tsx';
export { Notice, type NoticeTone } from './notice.tsx';
export { Pagination } from './pagination.tsx';
export { PasswordInput } from './password-input.tsx';
// PasswordStrength is left out on purpose: it uses @study-shack/shared, which would pull Zod
// into the first-load bundle. Import it from './password-strength.tsx' on the pages that need it.
export { ReduceMotionSwitch } from './reduce-motion-switch.tsx';
export { Select, type SelectOption } from './select.tsx';
export { Skeleton, SkeletonGroup } from './skeleton.tsx';
export { Stepper } from './stepper.tsx';
export { Switch } from './switch.tsx';
export { Tabs, type TabItem } from './tabs.tsx';
export { Textarea } from './textarea.tsx';
export { ThemeToggle } from './theme-toggle.tsx';
export { Toaster } from './toaster.tsx';
export { Tooltip } from './tooltip.tsx';
// BulkBar, CopyButton, StatTile and Timeline are left out on purpose: only portal screens
// use them, and this file is part of every visitor's first download. Import each from
// its own file.
