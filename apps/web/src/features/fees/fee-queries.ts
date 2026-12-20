import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import type {
  AdminFeeDue,
  AdminPayment,
  CashPaymentInput,
  CashWithDueInput,
  FeeDue,
  FeeDueRemindInput,
  FeeDueRemindResult,
  FeeDueStatus,
  FeeDueTotals,
  FeeDueUpdateInput,
  FeeMonth,
  FeeReminderInput,
  FeeReminderPreview,
  FeeReminderPreviewInput,
  FeeReminderResult,
  MyFeeSummary,
  Payment,
  PaymentCount,
  PaymentStatus,
  UpiSettings,
  UpiSettingsInput,
} from '@study-shack/shared';
import {
  apiDelete,
  apiGet,
  apiGetList,
  apiPatch,
  apiPost,
  apiPut,
  apiUpload,
} from '../../lib/api-client.ts';

// Fees and payments, for both portals.
//
// The cache keys are in one place because the live connection writes to them too
// (features/notifications/live-updates.ts): when a payment is submitted, verified or
// rejected, everything under `admin` and `mine` is fetched again.
export const feeKeys = {
  admin: ['admin', 'fees'] as const,
  upi: ['admin', 'fees', 'upi'] as const,
  paymentCount: ['admin', 'fees', 'payment-count'] as const,
  mine: ['me', 'fees'] as const,
  mySummary: ['me', 'fees', 'summary'] as const,
};

export const DUE_PAGE_SIZE = 20;
export const PAYMENT_PAGE_SIZE = 10;

// After the admin changes anything about fees: every fee list, total and count is
// fetched again, and so is the audit log, which has a new entry.
function refreshAdminFees(client: QueryClient): void {
  void client.invalidateQueries({ queryKey: feeKeys.admin });
  void client.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
}

// ---------- Admin: where students pay (Settings) ----------

export function useUpiSettings() {
  return useQuery({
    queryKey: feeKeys.upi,
    queryFn: ({ signal }) => apiGet<UpiSettings>('/admin/settings/upi', signal),
  });
}

function useUpiChange<Input>(change: (input: Input) => Promise<UpiSettings>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: (saved) => {
      client.setQueryData(feeKeys.upi, saved);
      // The old picture's bytes may still be in memory under the same address.
      void client.invalidateQueries({ queryKey: ['private-file'] });
      void client.invalidateQueries({ queryKey: ['admin', 'audit-logs'] });
    },
  });
}

export function useSaveUpiSettings() {
  return useUpiChange((input: UpiSettingsInput) =>
    apiPut<UpiSettings>('/admin/settings/upi', input),
  );
}

export function useSetUpiQr() {
  return useUpiChange((file: File) => {
    const form = new FormData();
    form.append('qr', file);
    return apiUpload<UpiSettings>('/admin/settings/upi-qr', form, 'PUT');
  });
}

export function useRemoveUpiQr() {
  return useUpiChange(() => apiDelete<UpiSettings>('/admin/settings/upi-qr'));
}

// ---------- Admin: fee reminders ----------

// What sending a reminder would do right now. `input` is null while the form is not
// complete enough to ask (no audience yet, or no amount).
export function useReminderPreview(input: FeeReminderPreviewInput | null) {
  return useQuery({
    queryKey: [...feeKeys.admin, 'reminder-preview', input],
    queryFn: () => apiPost<FeeReminderPreview>('/admin/fee-reminders/preview', input),
    enabled: input !== null,
    staleTime: 10_000,
    retry: false,
  });
}

export interface FeeReminderDraft {
  reminder: FeeReminderInput;
  // A QR code for this reminder only. Without one, the QR code in Settings is used.
  qr: File | null;
}

// Sends a fee reminder. It travels as a form with files: the reminder as JSON in the
// "payload" field, and the QR picture beside it.
export function useSendFeeReminder() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ reminder, qr }: FeeReminderDraft) => {
      const form = new FormData();
      form.append('payload', JSON.stringify(reminder));
      if (qr) form.append('qr', qr);
      return apiUpload<FeeReminderResult>('/admin/fee-reminders', form);
    },
    onSuccess: () => {
      refreshAdminFees(client);
      // A reminder is also a message in the sent history.
      void client.invalidateQueries({ queryKey: ['admin', 'notifications', 'list'] });
    },
  });
}

// ---------- Admin: fee dues ----------

export interface DueFilters {
  q: string;
  branchId: string;
  courseId: string;
  studentId: string;
  // "2026-12", or '' for every month.
  month: string;
}

export interface DueSearch extends DueFilters {
  // 'overdue' is "to pay, and past the due date". '' lists every status.
  status: FeeDueStatus | 'overdue' | '';
  page: number;
  limit?: number;
}

function filterParams(filters: DueFilters): URLSearchParams {
  const query = new URLSearchParams();
  for (const key of ['q', 'branchId', 'courseId', 'studentId', 'month'] as const) {
    if (filters[key]) query.set(key, filters[key]);
  }
  return query;
}

export function useAdminDues(search: DueSearch, enabled = true) {
  return useQuery({
    queryKey: [...feeKeys.admin, 'dues', 'list', search],
    queryFn: ({ signal }) => {
      const query = filterParams(search);
      query.set('page', String(search.page));
      query.set('limit', String(search.limit ?? DUE_PAGE_SIZE));
      if (search.status === 'overdue') query.set('overdue', 'true');
      else if (search.status) query.set('status', search.status);
      return apiGetList<AdminFeeDue>(`/admin/fee-dues?${query.toString()}`, signal);
    },
    enabled,
    placeholderData: keepPreviousData,
  });
}

// The sums above the list. They follow the filters, but not the status filter: the
// tiles show every status side by side.
export function useDueTotals(filters: DueFilters) {
  return useQuery({
    queryKey: [...feeKeys.admin, 'dues', 'totals', filters],
    queryFn: ({ signal }) => {
      const query = filterParams(filters).toString();
      return apiGet<FeeDueTotals>(`/admin/fee-dues/totals${query ? `?${query}` : ''}`, signal);
    },
    placeholderData: keepPreviousData,
  });
}

export function useFeeMonths(branchId: string, months = 6) {
  return useQuery({
    queryKey: [...feeKeys.admin, 'months', { branchId, months }],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({ months: String(months) });
      if (branchId) query.set('branchId', branchId);
      return apiGet<FeeMonth[]>(`/admin/fee-dues/months?${query.toString()}`, signal);
    },
    placeholderData: keepPreviousData,
  });
}

// One due. `known` is the row it was opened from, shown until the fresh copy arrives.
export function useAdminDue(id: string | null, known?: AdminFeeDue) {
  return useQuery({
    queryKey: [...feeKeys.admin, 'dues', 'detail', id],
    queryFn: ({ signal }) => apiGet<AdminFeeDue>(`/admin/fee-dues/${id ?? ''}`, signal),
    enabled: id !== null,
    ...(known ? { placeholderData: known } : {}),
    retry: false,
  });
}

function useDueChange<Input>(change: (input: Input) => Promise<AdminFeeDue>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: change,
    onSuccess: (saved) => {
      client.setQueryData([...feeKeys.admin, 'dues', 'detail', saved.id], saved);
      refreshAdminFees(client);
    },
  });
}

export function useUpdateDue(id: string) {
  return useDueChange((input: FeeDueUpdateInput) =>
    apiPatch<AdminFeeDue>(`/admin/fee-dues/${id}`, input),
  );
}

export function useCancelDue(id: string) {
  return useDueChange((reason: string) =>
    apiPost<AdminFeeDue>(`/admin/fee-dues/${id}/cancel`, { reason }),
  );
}

// Cash received for a due that is waiting to be paid.
export function useRecordCash(id: string) {
  return useDueChange((input: CashPaymentInput) =>
    apiPost<AdminFeeDue>(`/admin/fee-dues/${id}/cash`, input),
  );
}

// Cash received for a fee nobody had asked for yet. `studentId` is the student
// record's id.
export function useRecordCashWithDue(studentId: string) {
  return useDueChange((input: CashWithDueInput) =>
    apiPost<AdminFeeDue>(`/admin/students/${studentId}/cash-payments`, input),
  );
}

// "Remind unpaid": sends the students of these dues a reminder again.
export function useRemindDues() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: FeeDueRemindInput) =>
      apiPost<FeeDueRemindResult>('/admin/fee-dues/remind', input),
    onSuccess: () => {
      refreshAdminFees(client);
      void client.invalidateQueries({ queryKey: ['admin', 'notifications', 'list'] });
    },
  });
}

// ---------- Admin: payments ----------

export interface PaymentSearch {
  status: PaymentStatus | '';
  studentId: string;
  page: number;
}

export function useAdminPayments(search: PaymentSearch) {
  return useQuery({
    queryKey: [...feeKeys.admin, 'payments', 'list', search],
    queryFn: ({ signal }) => {
      const query = new URLSearchParams({
        page: String(search.page),
        limit: String(PAYMENT_PAGE_SIZE),
      });
      if (search.status) query.set('status', search.status);
      if (search.studentId) query.set('studentId', search.studentId);
      return apiGetList<AdminPayment>(`/admin/payments?${query.toString()}`, signal);
    },
    placeholderData: keepPreviousData,
  });
}

// How many payments are waiting to be checked, for the badge beside "Fees". The live
// connection keeps it right; asking again every minute covers a connection that is down.
export function useWaitingPaymentCount(enabled = true): number {
  const query = useQuery({
    queryKey: feeKeys.paymentCount,
    queryFn: async ({ signal }) =>
      (await apiGet<PaymentCount>('/admin/payments/count', signal)).submitted,
    enabled,
    refetchInterval: 60_000,
  });
  return query.data ?? 0;
}

export function useVerifyPayment() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiPost<AdminPayment>(`/admin/payments/${id}/verify`),
    onSettled: () => refreshAdminFees(client),
  });
}

export function useRejectPayment() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) =>
      apiPost<AdminPayment>(`/admin/payments/${id}/reject`, { reason }),
    onSettled: () => refreshAdminFees(client),
  });
}

// ---------- The student's own fees ----------

export const MY_DUE_PAGE_SIZE = 20;

export function useMyDues(status: 'open' | 'closed', page: number) {
  return useQuery({
    queryKey: [...feeKeys.mine, 'dues', { status, page }],
    queryFn: ({ signal }) =>
      apiGetList<FeeDue>(
        `/me/fee-dues?status=${status}&page=${page}&limit=${MY_DUE_PAGE_SIZE}`,
        signal,
      ),
    placeholderData: keepPreviousData,
  });
}

// What is left to pay, for the badge beside "Fees" and the top of the fees page.
export function useMyFeeSummary(enabled = true) {
  return useQuery({
    queryKey: feeKeys.mySummary,
    queryFn: ({ signal }) => apiGet<MyFeeSummary>('/me/fee-summary', signal),
    enabled,
    refetchInterval: 120_000,
  });
}

export function useMyDue(id: string | undefined) {
  return useQuery({
    queryKey: [...feeKeys.mine, 'due', id],
    queryFn: ({ signal }) => apiGet<FeeDue>(`/me/fee-dues/${id ?? ''}`, signal),
    enabled: Boolean(id),
    retry: false,
  });
}

export interface PaymentReport {
  transactionId: string;
  paidOn: string;
  screenshot: File | null;
}

// "I have paid": the transaction ID, the day, and a screenshot if there is one. The
// answer is the due as it is now (being checked).
export function useSubmitPayment(dueId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ transactionId, paidOn, screenshot }: PaymentReport) => {
      const form = new FormData();
      form.append('transactionId', transactionId);
      form.append('paidOn', paidOn);
      if (screenshot) form.append('screenshot', screenshot);
      return apiUpload<FeeDue>(`/me/fee-dues/${dueId}/payments`, form);
    },
    onSuccess: (due) => {
      client.setQueryData([...feeKeys.mine, 'due', due.id], due);
      void client.invalidateQueries({ queryKey: feeKeys.mine });
    },
  });
}

export function useMyPayments(page: number) {
  return useQuery({
    queryKey: [...feeKeys.mine, 'payments', page],
    queryFn: ({ signal }) =>
      apiGetList<Payment>(`/me/payments?page=${page}&limit=${PAYMENT_PAGE_SIZE}`, signal),
    placeholderData: keepPreviousData,
  });
}
