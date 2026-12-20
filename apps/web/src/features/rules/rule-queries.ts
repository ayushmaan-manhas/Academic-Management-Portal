import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { MyRules, Rule, RuleInput, RuleUpdateInput } from '@study-shack/shared';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../../lib/api-client.ts';

// Rules and regulations, for both portals.
export const ruleKeys = {
  admin: ['admin', 'rules'] as const,
  mine: ['me', 'rules'] as const,
};

// What the server answers after adding or changing a rule.
export interface RuleChange {
  rule: Rule;
  // How many students were told, when the teacher asked for that.
  notified: number;
}

function afterChange(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: ruleKeys.admin });
  void client.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
}

// ---------- Admin ----------

export function useAdminRules() {
  return useQuery({
    queryKey: ruleKeys.admin,
    queryFn: ({ signal }) => apiGet<Rule[]>('/admin/rules', signal),
  });
}

export function useCreateRule() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: RuleInput) => apiPost<RuleChange>('/admin/rules', input),
    onSuccess: () => afterChange(client),
  });
}

export function useUpdateRule() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: RuleUpdateInput }) =>
      apiPatch<RuleChange>(`/admin/rules/${id}`, input),
    onSuccess: () => afterChange(client),
  });
}

// The "shown to students" switch. It moves at once and goes back if the server refuses
// (an "optimistic update").
export function useSetRuleShown() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      apiPatch<RuleChange>(`/admin/rules/${id}`, { isActive }),
    onMutate: async ({ id, isActive }) => {
      await client.cancelQueries({ queryKey: ruleKeys.admin });
      const before = client.getQueryData<Rule[]>(ruleKeys.admin);
      client.setQueryData<Rule[]>(ruleKeys.admin, (rules) =>
        rules?.map((rule) => (rule.id === id ? { ...rule, isActive } : rule)),
      );
      return { before };
    },
    onError: (_error, _input, context) => {
      if (context?.before) client.setQueryData(ruleKeys.admin, context.before);
    },
    onSettled: () => afterChange(client),
  });
}

export function useDeleteRule() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiDelete<{ deleted: boolean }>(`/admin/rules/${id}`),
    onSuccess: () => afterChange(client),
  });
}

// Saves the whole list's order in one request. The list on screen is already in the
// new order when the request leaves; if the server refuses, it goes back.
const REORDER_KEY = ['admin', 'rules', 'reorder'] as const;

export function useReorderRules() {
  const client = useQueryClient();
  // Two moves made quickly overlap. Only the last one to finish may write the server's
  // answer into the list, or the rule just moved would jump back for a moment.
  const isLastMove = (): boolean => client.isMutating({ mutationKey: REORDER_KEY }) <= 1;
  return useMutation({
    mutationKey: REORDER_KEY,
    mutationFn: (ids: string[]) => apiPut<Rule[]>('/admin/rules/order', { ids }),
    onMutate: async (ids) => {
      await client.cancelQueries({ queryKey: ruleKeys.admin });
      const before = client.getQueryData<Rule[]>(ruleKeys.admin);
      if (before) {
        const byId = new Map(before.map((rule) => [rule.id, rule]));
        client.setQueryData<Rule[]>(
          ruleKeys.admin,
          ids.flatMap((id) => byId.get(id) ?? []),
        );
      }
      return { before };
    },
    onError: (_error, _ids, context) => {
      if (context?.before) client.setQueryData(ruleKeys.admin, context.before);
    },
    onSuccess: (saved) => {
      if (isLastMove()) client.setQueryData(ruleKeys.admin, saved);
    },
    onSettled: () => {
      if (isLastMove()) afterChange(client);
    },
  });
}

// ---------- Students ----------

export function useMyRules() {
  return useQuery({
    queryKey: ruleKeys.mine,
    queryFn: ({ signal }) => apiGet<MyRules>('/me/rules', signal),
  });
}
