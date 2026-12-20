import { Router, type Request, type RequestHandler } from 'express';
import {
  ruleIdParamsSchema,
  ruleInputSchema,
  ruleOrderSchema,
  ruleUpdateSchema,
  type RuleInput,
  type RuleOrderInput,
  type RuleUpdateInput,
} from '@study-shack/shared';
import { sendData } from '../../lib/api-response.js';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { validate, validBody, validParams } from '../../middleware/validate.js';
import { actorOf } from '../branches/branch.routes.js';
import * as rules from './rule.service.js';

export function createRuleRouter(): Router {
  const router = Router();
  const admin: RequestHandler[] = [requireAuth(), requireRole('admin')];
  const student: RequestHandler[] = [requireAuth(), requireRole('student')];
  const idOf = (req: Request): string => validParams<{ id: string }>(req).id;

  // ---------- Admin ----------

  router.get('/admin/rules', ...admin, async (_req, res) => {
    sendData(res, await rules.listRules());
  });

  router.post('/admin/rules', ...admin, validate({ body: ruleInputSchema }), async (req, res) => {
    sendData(res, await rules.createRule(validBody<RuleInput>(req), actorOf(req)), 201);
  });

  // The whole list's order in one request.
  router.put(
    '/admin/rules/order',
    ...admin,
    validate({ body: ruleOrderSchema }),
    async (req, res) => {
      sendData(res, await rules.reorderRules(validBody<RuleOrderInput>(req), actorOf(req)));
    },
  );

  router.patch(
    '/admin/rules/:id',
    ...admin,
    validate({ params: ruleIdParamsSchema, body: ruleUpdateSchema }),
    async (req, res) => {
      sendData(
        res,
        await rules.updateRule(idOf(req), validBody<RuleUpdateInput>(req), actorOf(req)),
      );
    },
  );

  router.delete(
    '/admin/rules/:id',
    ...admin,
    validate({ params: ruleIdParamsSchema }),
    async (req, res) => {
      await rules.deleteRule(idOf(req), actorOf(req));
      sendData(res, { deleted: true });
    },
  );

  // ---------- Students ----------

  router.get('/me/rules', ...student, async (_req, res) => {
    sendData(res, await rules.listActiveRules());
  });

  return router;
}
