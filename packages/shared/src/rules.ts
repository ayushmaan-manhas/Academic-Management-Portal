import { z } from 'zod';
import { objectIdSchema, optionalTextSchema, textSchema } from './common.js';

// Rules and regulations: a list the teacher writes and orders, and students read in
// their portal. A rule that is not active is kept but hidden from students.

export const MAX_RULES = 100;
export const RULE_TITLE_MAX = 140;
export const RULE_BODY_MAX = 2000;

// POST /admin/rules
export const ruleInputSchema = z.object({
  title: textSchema('the rule', 3, RULE_TITLE_MAX),
  // More to say about the rule, if anything.
  body: optionalTextSchema(RULE_BODY_MAX),
  isActive: z.boolean().default(true),
  // Tell every student that the rules have changed.
  notify: z.boolean().default(false),
});
export type RuleInput = z.infer<typeof ruleInputSchema>;
export type RuleFormValues = z.input<typeof ruleInputSchema>;

// PATCH /admin/rules/:id. Only the parts that are sent change, so the list's
// "shown to students" switch can send `isActive` alone.
export const ruleUpdateSchema = z
  .object({
    title: textSchema('the rule', 3, RULE_TITLE_MAX).optional(),
    body: z
      .string()
      .trim()
      .max(RULE_BODY_MAX, `Use at most ${RULE_BODY_MAX} characters.`)
      .optional(),
    isActive: z.boolean().optional(),
    notify: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.title !== undefined || value.body !== undefined || value.isActive !== undefined,
    { message: 'There is nothing to change.' },
  );
export type RuleUpdateInput = z.infer<typeof ruleUpdateSchema>;

// PUT /admin/rules/order: every rule's id, in the new order.
export const ruleOrderSchema = z.object({
  ids: z
    .array(objectIdSchema)
    .min(1, 'There are no rules to order.')
    .max(MAX_RULES)
    .refine((ids) => new Set(ids).size === ids.length, 'A rule is in the list twice.'),
});
export type RuleOrderInput = z.infer<typeof ruleOrderSchema>;

export const ruleIdParamsSchema = z.object({ id: objectIdSchema });

// A rule as the admin sees it.
export const ruleSchema = z.object({
  id: z.string(),
  title: z.string(),
  body: z.string(),
  isActive: z.boolean(),
  updatedAt: z.string(),
});
export type Rule = z.infer<typeof ruleSchema>;

// GET /me/rules: the active rules in the teacher's order.
export const myRulesSchema = z.object({
  items: z.array(z.object({ id: z.string(), title: z.string(), body: z.string() })),
  // When the list last changed in any way (a rule added, edited, hidden, removed or
  // moved), or null when it never has.
  updatedAt: z.string().nullable(),
});
export type MyRules = z.infer<typeof myRulesSchema>;
