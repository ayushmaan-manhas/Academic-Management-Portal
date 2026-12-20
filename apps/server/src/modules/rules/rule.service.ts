import type { ClientSession, Types } from 'mongoose';
import {
  MAX_RULES,
  type MyRules,
  type Rule as RuleView,
  type RuleInput,
  type RuleOrderInput,
  type RuleUpdateInput,
} from '@study-shack/shared';
import { AppError } from '../../lib/app-error.js';
import { withTransaction } from '../../lib/with-transaction.js';
import { recordAudit } from '../audit/audit.service.js';
import type { Actor } from '../branches/branch.service.js';
import { deliver } from '../notifications/notification.service.js';
import { SettingsModel } from '../settings/settings.model.js';
import { getAcademySettings } from '../settings/settings.service.js';
import { UserModel } from '../users/user.model.js';
import { RuleModel, type Rule } from './rule.model.js';

// Rules and regulations: the teacher writes and orders them, students read them.

type StoredRule = Rule & { _id: Types.ObjectId };

const IN_ORDER = { order: 1, _id: 1 } as const;

const notFound = (): AppError => new AppError(404, 'RULE_NOT_FOUND', 'This rule was not found.');

const toView = (rule: StoredRule): RuleView => ({
  id: String(rule._id),
  title: rule.title,
  body: rule.body,
  isActive: rule.isActive,
  updatedAt: rule.updatedAt.toISOString(),
});

// "Phones stay in bags", shortened for the audit log if it is very long.
const quoted = (title: string): string =>
  `"${title.length > 60 ? `${title.slice(0, 57)}…` : title}"`;

// Notes the moment the list changed, for the "last updated" line students see. One
// date for the whole list, so removing or moving a rule counts too.
async function touchRules(session: ClientSession, now: Date): Promise<void> {
  await SettingsModel.updateOne({ key: 'main' }, { $set: { rulesUpdatedAt: now } }, { session });
}

// Tells every active student that the rules have changed, inside the caller's
// transaction. Returns how many were told.
async function tellStudents(actor: Actor, session: ClientSession): Promise<number> {
  const students = await UserModel.find({ role: 'student', status: 'active' }, { name: 1 })
    .session(session)
    .lean();
  if (students.length === 0) return 0;
  await deliver(
    {
      kind: 'system',
      event: 'rules.updated',
      title: 'The rules have changed',
      body: 'The teacher has updated the Rules & Regulations. Please read them again.',
      link: '/student/rules',
      audience: { type: 'all', label: 'Everyone', ids: [] },
      createdBy: actor.id,
      recipients: students.map((student) => ({
        userId: student._id,
        name: student.name,
        emails: [],
      })),
    },
    session,
  );
  return students.length;
}

// ---------- Admin ----------

export async function listRules(): Promise<RuleView[]> {
  return (await RuleModel.find({}).sort(IN_ORDER).lean()).map(toView);
}

export interface RuleChange {
  rule: RuleView;
  // How many students were told, when the teacher asked for that.
  notified: number;
}

// A new rule goes to the end of the list.
export async function createRule(input: RuleInput, actor: Actor): Promise<RuleChange> {
  // Make sure the settings document exists before the transaction writes to it.
  await getAcademySettings();
  return withTransaction(async (session) => {
    if ((await RuleModel.countDocuments({}).session(session)) >= MAX_RULES) {
      throw new AppError(
        409,
        'TOO_MANY_RULES',
        `There can be at most ${MAX_RULES} rules. Remove one you no longer need first.`,
      );
    }
    const last = await RuleModel.findOne({}, { order: 1 })
      .sort({ order: -1 })
      .session(session)
      .lean();
    const now = new Date();
    const [created] = await RuleModel.create(
      [
        {
          title: input.title,
          body: input.body,
          isActive: input.isActive,
          order: (last?.order ?? 0) + 1,
          updatedBy: actor.id,
        },
      ],
      { session },
    );
    if (!created) throw new Error('The rule was not created.');
    await touchRules(session, now);
    await recordAudit(
      {
        actorId: actor.id,
        action: 'rule.created',
        entity: 'rule',
        entityId: created.id,
        summary: `Added the rule ${quoted(input.title)}${input.isActive ? '' : ', hidden from students'}.`,
        ip: actor.ip,
      },
      session,
    );
    const notified = input.notify ? await tellStudents(actor, session) : 0;
    return { rule: toView(created.toObject()), notified };
  });
}

export async function updateRule(
  id: string,
  input: RuleUpdateInput,
  actor: Actor,
): Promise<RuleChange> {
  await getAcademySettings();
  return withTransaction(async (session) => {
    const before = await RuleModel.findById(id).session(session).lean();
    if (!before) throw notFound();
    const now = new Date();
    const updated = await RuleModel.findByIdAndUpdate(
      id,
      {
        $set: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.body !== undefined ? { body: input.body } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          updatedBy: actor.id,
        },
      },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) throw notFound();

    const textChanged = updated.title !== before.title || updated.body !== before.body;
    const shownChanged = updated.isActive !== before.isActive;
    if (textChanged || shownChanged) {
      await touchRules(session, now);
      const parts = [
        ...(textChanged ? [`Changed the rule ${quoted(updated.title)}`] : []),
        ...(shownChanged
          ? [
              `${updated.isActive ? 'Showed' : 'Hid'} the rule ${quoted(updated.title)} ${updated.isActive ? 'to' : 'from'} students`,
            ]
          : []),
      ];
      await recordAudit(
        {
          actorId: actor.id,
          action: 'rule.updated',
          entity: 'rule',
          entityId: id,
          summary: `${parts.join('. ')}.`,
          ip: actor.ip,
        },
        session,
      );
    }
    const notified = input.notify ? await tellStudents(actor, session) : 0;
    return { rule: toView(updated), notified };
  });
}

export async function deleteRule(id: string, actor: Actor): Promise<void> {
  await getAcademySettings();
  await withTransaction(async (session) => {
    const removed = await RuleModel.findByIdAndDelete(id, { session }).lean();
    if (!removed) throw notFound();
    await touchRules(session, new Date());
    await recordAudit(
      {
        actorId: actor.id,
        action: 'rule.deleted',
        entity: 'rule',
        entityId: id,
        summary: `Deleted the rule ${quoted(removed.title)}.`,
        ip: actor.ip,
      },
      session,
    );
  });
}

// Saves a new order for the whole list in one request. The ids must be exactly the
// rules that exist: if a rule was added or removed in another tab in the meantime,
// the order on screen is out of date and is refused.
export async function reorderRules(input: RuleOrderInput, actor: Actor): Promise<RuleView[]> {
  await getAcademySettings();
  await withTransaction(async (session) => {
    const current = await RuleModel.find({}, { order: 1 }).sort(IN_ORDER).session(session).lean();
    const currentIds = current.map((rule) => String(rule._id));
    const same =
      currentIds.length === input.ids.length &&
      new Set([...currentIds, ...input.ids]).size === currentIds.length;
    if (!same) {
      throw new AppError(
        409,
        'RULES_CHANGED',
        'The list of rules has changed since this page was loaded. Reload it and move the rule again.',
      );
    }
    if (currentIds.every((id, index) => id === input.ids[index])) return;

    await RuleModel.bulkWrite(
      input.ids.map((id, index) => ({
        updateOne: { filter: { _id: id }, update: { $set: { order: index + 1 } } },
      })),
      // The order is not a change to a rule's words, so its own date stays as it is.
      { session, timestamps: false },
    );
    await touchRules(session, new Date());
    await recordAudit(
      {
        actorId: actor.id,
        action: 'rule.reordered',
        entity: 'rule',
        summary: 'Changed the order of the rules.',
        ip: actor.ip,
      },
      session,
    );
  });
  return listRules();
}

// ---------- Students ----------

// The rules students see: the active ones, in the teacher's order.
export async function listActiveRules(): Promise<MyRules> {
  const [rules, settings] = await Promise.all([
    RuleModel.find({ isActive: true }, { title: 1, body: 1 }).sort(IN_ORDER).lean(),
    SettingsModel.findOne({ key: 'main' }, { rulesUpdatedAt: 1 }).lean(),
  ]);
  return {
    items: rules.map((rule) => ({ id: String(rule._id), title: rule.title, body: rule.body })),
    updatedAt: settings?.rulesUpdatedAt ? settings.rulesUpdatedAt.toISOString() : null,
  };
}
