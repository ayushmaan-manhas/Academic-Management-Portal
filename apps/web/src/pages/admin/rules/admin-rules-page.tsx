import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type Modifier,
  type UniqueIdentifier,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  ArrowDown,
  ArrowUp,
  EyeOff,
  GripVertical,
  Pencil,
  Plus,
  ScrollText,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { MAX_RULES, type Rule } from '@study-shack/shared';
import {
  Badge,
  Button,
  Card,
  Dialog,
  EmptyState,
  Notice,
  Skeleton,
  SkeletonGroup,
  Switch,
  toast,
} from '../../../components/ui/index.ts';
import {
  useAdminRules,
  useDeleteRule,
  useReorderRules,
  useSetRuleShown,
} from '../../../features/rules/rule-queries.ts';
import { ApiError } from '../../../lib/api-client.ts';
import { cn } from '../../../lib/cn.ts';
import { formatNumber } from '../../../lib/format.ts';
import { useReducedMotion } from '../../../motion/motion-preference.tsx';
import { RuleFormDialog } from './rule-form-dialog.tsx';

type Direction = 'up' | 'down';

// A rule moves up and down only, never sideways.
const keepInColumn: Modifier = ({ transform }) => ({ ...transform, x: 0 });

const moveButtonId = (ruleId: string, direction: Direction): string =>
  `rule-${ruleId}-${direction}`;

const messageOf = (error: unknown, fallback: string): string =>
  error instanceof ApiError ? error.message : fallback;

function summaryOf(rules: ReadonlyArray<Rule>): string {
  const shown = rules.filter((rule) => rule.isActive).length;
  const total = rules.length === 1 ? '1 rule' : `${formatNumber(rules.length)} rules`;
  if (shown === rules.length) return `${total}, all shown to students.`;
  if (shown === 0) return `${total}, none shown to students.`;
  return `${total}, ${formatNumber(shown)} shown to students.`;
}

interface RuleRowProps {
  rule: Rule;
  // The number students see beside the rule, or null when it is hidden from them.
  number: number | null;
  isFirst: boolean;
  isLast: boolean;
  reducedMotion: boolean;
  onMove: (direction: Direction) => void;
  onShownChange: (isActive: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}

function RuleRow({
  rule,
  number,
  isFirst,
  isLast,
  reducedMotion,
  onMove,
  onShownChange,
  onEdit,
  onDelete,
}: RuleRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: rule.id,
    // The other rows slide out of the way. With reduced motion they jump instead.
    transition: reducedMotion ? null : { duration: 200, easing: 'cubic-bezier(0.25, 1, 0.5, 1)' },
  });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'glass relative rounded-card p-3 sm:p-4',
        isDragging && 'z-10 border-brand/60 shadow-glow',
      )}
    >
      <div className="flex items-start gap-3">
        {/* Stacked on a phone to leave the rule its width; side by side from 640 px. */}
        <div className="flex shrink-0 flex-col items-center gap-2 sm:flex-row sm:gap-1">
          <button
            type="button"
            ref={setActivatorNodeRef}
            aria-label={`Move the rule: ${rule.title}`}
            className={cn(
              'grid size-11 touch-none place-items-center rounded-control text-ink-muted transition-colors duration-150 hover:bg-brand/12 hover:text-ink',
              isDragging ? 'cursor-grabbing' : 'cursor-grab',
            )}
            {...attributes}
            {...listeners}
          >
            <GripVertical aria-hidden="true" className="size-5" strokeWidth={1.5} />
          </button>
          <span
            aria-hidden="true"
            className={cn(
              'grid size-9 place-items-center rounded-full border font-display text-sm font-medium',
              number === null
                ? 'border-line text-ink-muted'
                : 'border-brand/40 bg-brand/12 text-brand',
            )}
          >
            {number === null ? <EyeOff className="size-4" strokeWidth={1.5} /> : number}
          </span>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start gap-x-3 gap-y-1">
            <h3 className="min-w-0 flex-1 basis-48 font-medium break-words text-ink">
              {/* The space sits outside the hidden part, so it is never trimmed away. */}
              <span className="sr-only">
                {number === null ? 'Hidden rule:' : `Rule ${number}:`}
              </span>{' '}
              {rule.title}
            </h3>
            {rule.isActive ? null : (
              <Badge tone="neutral" icon={EyeOff}>
                Hidden from students
              </Badge>
            )}
          </div>
          {rule.body ? (
            <p className="mt-1 line-clamp-2 text-sm break-words whitespace-pre-line text-ink-muted">
              {rule.body}
            </p>
          ) : null}

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <Switch
              label={
                <>
                  Shown to students<span className="sr-only">: {rule.title}</span>
                </>
              }
              checked={rule.isActive}
              onChange={(event) => onShownChange(event.target.checked)}
            />
            <div className="ml-auto flex items-center gap-1">
              <Button
                id={moveButtonId(rule.id, 'up')}
                variant="ghost"
                size="sm"
                className="w-9 px-0"
                disabled={isFirst}
                aria-label={`Move up: ${rule.title}`}
                onClick={() => onMove('up')}
              >
                <ArrowUp aria-hidden="true" className="size-4" strokeWidth={1.5} />
              </Button>
              <Button
                id={moveButtonId(rule.id, 'down')}
                variant="ghost"
                size="sm"
                className="w-9 px-0"
                disabled={isLast}
                aria-label={`Move down: ${rule.title}`}
                onClick={() => onMove('down')}
              >
                <ArrowDown aria-hidden="true" className="size-4" strokeWidth={1.5} />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="w-9 px-0"
                aria-label={`Edit: ${rule.title}`}
                onClick={onEdit}
              >
                <Pencil aria-hidden="true" className="size-4" strokeWidth={1.5} />
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="w-9 px-0 text-danger"
                aria-label={`Delete: ${rule.title}`}
                onClick={onDelete}
              >
                <Trash2 aria-hidden="true" className="size-4" strokeWidth={1.5} />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </li>
  );
}

interface RuleListProps {
  rules: ReadonlyArray<Rule>;
  onEdit: (rule: Rule) => void;
  onDelete: (rule: Rule) => void;
}

// The list the teacher orders: by dragging a rule's handle (mouse, finger, or Space and
// the arrow keys), or with the "Move up" and "Move down" buttons. Either way the whole
// order is saved in one request.
function RuleList({ rules, onEdit, onDelete }: RuleListProps) {
  const reducedMotion = useReducedMotion();
  const reorder = useReorderRules();
  const setShown = useSetRuleShown();
  // What the last move did, read out by screen readers.
  const [said, setSaid] = useState('');
  // The button to give the focus back to once the list is drawn in its new order.
  const focusAfter = useRef<string | null>(null);

  const sensors = useSensors(
    // A drag starts after 6 px, so a tap on the handle is not taken for one.
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const ids = rules.map((rule) => rule.id);
  const order = ids.join(',');

  useEffect(() => {
    const id = focusAfter.current;
    if (!id) return;
    focusAfter.current = null;
    const button = document.getElementById(id);
    if (button instanceof HTMLButtonElement && !button.disabled) {
      button.focus();
      return;
    }
    // The rule reached the top or the bottom, so that button is now off: use the other.
    const other = id.endsWith('-up') ? id.replace(/-up$/, '-down') : id.replace(/-down$/, '-up');
    document.getElementById(other)?.focus();
  }, [order]);

  const saveOrder = (from: number, to: number): void => {
    const moved = rules[from];
    if (!moved || from === to || to < 0 || to >= rules.length) return;
    setSaid(`“${moved.title}” is now at place ${to + 1} of ${rules.length}.`);
    reorder.mutate(arrayMove(ids, from, to), {
      onError: (error) => {
        setSaid('The new order was not saved.');
        toast.error('The new order was not saved', {
          description: messageOf(error, 'Check your connection and try again.'),
        });
      },
    });
  };

  const onDragEnd = ({ active, over }: DragEndEvent): void => {
    if (!over || active.id === over.id) return;
    saveOrder(ids.indexOf(String(active.id)), ids.indexOf(String(over.id)));
  };

  const titleOf = (id: UniqueIdentifier): string =>
    rules.find((rule) => rule.id === id)?.title ?? 'the rule';
  const placeOf = (id: UniqueIdentifier): number => ids.indexOf(String(id)) + 1;

  // What a screen reader says during a keyboard drag, in plain words.
  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      `Picked up “${titleOf(active.id)}”. It is at place ${placeOf(active.id)} of ${rules.length}.`,
    onDragOver: ({ over }) =>
      over ? `Now at place ${placeOf(over.id)} of ${rules.length}.` : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `Dropped “${titleOf(active.id)}” at place ${placeOf(over.id)} of ${rules.length}.`
        : `“${titleOf(active.id)}” went back to its place.`,
    onDragCancel: ({ active }) =>
      `Moving was cancelled. “${titleOf(active.id)}” is back at its place.`,
  };

  let shownSoFar = 0;

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        modifiers={[keepInColumn]}
        onDragEnd={onDragEnd}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable:
              'To move a rule, press Space or Enter. Use the up and down arrow keys to move it, press Space or Enter again to drop it, or Escape to cancel.',
          },
        }}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ol aria-label="Rules, in the order students see them" className="grid gap-3">
            {rules.map((rule, index) => {
              if (rule.isActive) shownSoFar += 1;
              return (
                <RuleRow
                  key={rule.id}
                  rule={rule}
                  number={rule.isActive ? shownSoFar : null}
                  isFirst={index === 0}
                  isLast={index === rules.length - 1}
                  reducedMotion={reducedMotion}
                  onMove={(direction) => {
                    focusAfter.current = moveButtonId(rule.id, direction);
                    saveOrder(index, direction === 'up' ? index - 1 : index + 1);
                  }}
                  onShownChange={(isActive) =>
                    setShown.mutate(
                      { id: rule.id, isActive },
                      {
                        onError: (error) =>
                          toast.error('The rule was not changed', {
                            description: messageOf(error, 'Check your connection and try again.'),
                          }),
                      },
                    )
                  }
                  onEdit={() => onEdit(rule)}
                  onDelete={() => onDelete(rule)}
                />
              );
            })}
          </ol>
        </SortableContext>
      </DndContext>
      <p aria-live="polite" className="sr-only">
        {said}
      </p>
    </>
  );
}

// "Rules and regulations" (/admin/rules): the teacher writes the rules, puts them in
// order, and chooses which ones students see.
export function AdminRulesPage() {
  const rules = useAdminRules();
  const remove = useDeleteRule();

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Rule | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  // Kept after the dialog closes, so its title does not go blank while it fades away.
  const [deleting, setDeleting] = useState<Rule | null>(null);

  const list = rules.data ?? [];
  const full = list.length >= MAX_RULES;

  const add = (): void => {
    setEditing(null);
    setFormOpen(true);
  };

  const confirmDelete = (): void => {
    if (!deleting) return;
    remove.mutate(deleting.id, {
      onSuccess: () => {
        toast.success('Rule deleted');
        setDeleteOpen(false);
      },
      onError: (error) =>
        toast.error('The rule was not deleted', {
          description: messageOf(error, 'Check your connection and try again.'),
        }),
    });
  };

  return (
    <div className="grid gap-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h2 className="font-display text-title font-semibold text-ink">Rules and regulations</h2>
          <p className="mt-1 max-w-2xl text-ink-muted">
            {rules.data && rules.data.length > 0
              ? summaryOf(rules.data)
              : 'What you expect from every student. They read these in their portal.'}
          </p>
        </div>
        <Button
          onClick={add}
          disabled={full || !rules.data}
          leftIcon={<Plus aria-hidden="true" className="size-4" strokeWidth={2} />}
        >
          Add a rule
        </Button>
      </header>

      {full ? (
        <Notice tone="info">
          The list is full at {MAX_RULES} rules. Delete one before adding another.
        </Notice>
      ) : null}

      {rules.isPending ? (
        <SkeletonGroup label="Loading the rules" className="grid gap-3">
          <Skeleton className="h-28 rounded-card" />
          <Skeleton className="h-28 rounded-card" />
          <Skeleton className="h-28 rounded-card" />
          <Skeleton className="h-28 rounded-card" />
        </SkeletonGroup>
      ) : rules.isError ? (
        <Card padded={false}>
          <EmptyState
            tone="danger"
            icon={WifiOff}
            title="The rules could not load"
            description={messageOf(rules.error, 'Check your connection and try again.')}
            action={
              <Button variant="secondary" onClick={() => void rules.refetch()}>
                Try again
              </Button>
            }
          />
        </Card>
      ) : list.length === 0 ? (
        <Card padded={false}>
          <EmptyState
            icon={ScrollText}
            title="No rules yet"
            description="Write the first one: being on time, homework, phones in class, fees."
            action={
              <Button
                onClick={add}
                leftIcon={<Plus aria-hidden="true" className="size-4" strokeWidth={2} />}
              >
                Add the first rule
              </Button>
            }
          />
        </Card>
      ) : (
        <>
          <RuleList
            rules={list}
            onEdit={(rule) => {
              setEditing(rule);
              setFormOpen(true);
            }}
            onDelete={(rule) => {
              setDeleting(rule);
              setDeleteOpen(true);
            }}
          />
          {list.length > 1 ? (
            <p className="text-sm text-ink-muted">
              To change the order, drag a rule by its handle or use the arrows. The new order is
              saved at once.
            </p>
          ) : null}
        </>
      )}

      <RuleFormDialog open={formOpen} onClose={() => setFormOpen(false)} rule={editing} />

      <Dialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title="Delete this rule?"
        description={
          deleting
            ? `“${deleting.title}” will be removed for good. To keep it but hide it from students, turn off “Shown to students” instead.`
            : undefined
        }
        footer={
          <>
            <Button variant="ghost" data-autofocus onClick={() => setDeleteOpen(false)}>
              Keep it
            </Button>
            <Button variant="danger" loading={remove.isPending} onClick={confirmDelete}>
              Delete for good
            </Button>
          </>
        }
      >
        {null}
      </Dialog>
    </div>
  );
}
