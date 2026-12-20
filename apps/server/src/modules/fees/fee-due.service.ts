import { Types, type QueryFilter } from 'mongoose';
import type {
  AdminFeeDue,
  AdminFeeDueListQuery,
  FeeDue as FeeDueView,
  FeeDueCancelInput,
  FeeDueTotals,
  FeeDueTotalsQuery,
  FeeDueUpdateInput,
  FeeMonth,
  FeeMonthsQuery,
  MyFeeDueListQuery,
  MyFeeSummary,
  UserRole,
} from '@study-shack/shared';
import type { PageMeta } from '../../lib/api-response.js';
import { AppError } from '../../lib/app-error.js';
import { formatIstDate } from '../../lib/dates.js';
import { formatInr } from '../../lib/money.js';
import { containsPattern } from '../../lib/search.js';
import { afterCommit, withTransaction } from '../../lib/with-transaction.js';
import { realtime } from '../../realtime/hub.js';
import { recordAudit } from '../audit/audit.service.js';
import type { Actor } from '../branches/branch.service.js';
import { qrFilePath } from '../settings/upi.service.js';
import { EnrollmentModel } from '../students/enrollment.model.js';
import { StudentModel } from '../students/student.model.js';
import { UserModel } from '../users/user.model.js';
import { FeeDueModel, type FeeDue } from './fee-due.model.js';
import {
  dueNotFound,
  latestPaymentsFor,
  toAdminDue,
  toAdminDues,
  toDueView,
  toDueViews,
  todayInIndia,
  type StoredDue,
} from './fee.views.js';

// Reading and changing fee dues: the admin's list with its totals, and a student's own.

// ---------- The admin's list ----------

type DueFilters = FeeDueTotalsQuery;

// Student records whose name or admission number holds the typed text.
async function studentIdsMatching(q: string): Promise<Types.ObjectId[]> {
  const pattern = containsPattern(q);
  const users = await UserModel.find({ role: 'student', name: pattern }, { _id: 1 }).lean();
  const students = await StudentModel.find(
    { $or: [{ userId: { $in: users.map((user) => user._id) } }, { admissionNo: pattern }] },
    { _id: 1 },
  ).lean();
  return students.map((student) => student._id);
}

// The filters that say whose dues to look at: everything except the status.
async function scopeFilter(filters: DueFilters): Promise<QueryFilter<FeeDue>> {
  const filter: QueryFilter<FeeDue> = {};
  if (filters.branchId) filter.branchId = new Types.ObjectId(filters.branchId);
  if (filters.month) filter.month = filters.month;

  // Each of these narrows the students down; together they must all hold.
  const studentSets: Types.ObjectId[][] = [];
  if (filters.studentId) studentSets.push([new Types.ObjectId(filters.studentId)]);
  if (filters.q) studentSets.push(await studentIdsMatching(filters.q));
  if (filters.courseId) {
    // A due is a student's total, not one course's fee, so "course" means "students
    // who are in that course now".
    studentSets.push(
      await EnrollmentModel.distinct('studentId', {
        courseId: new Types.ObjectId(filters.courseId),
        isActive: true,
      }),
    );
  }
  const [first, ...others] = studentSets;
  if (first) {
    const allowed = others.map((ids) => new Set(ids.map((id) => String(id))));
    filter.studentId = {
      $in: first.filter((id) => allowed.every((set) => set.has(String(id)))),
    };
  }
  return filter;
}

function withStatus(
  filter: QueryFilter<FeeDue>,
  filters: Pick<DueFilters, 'status' | 'overdue'>,
): QueryFilter<FeeDue> {
  if (filters.overdue === 'true') {
    return { ...filter, status: 'pending', dueDate: { $lt: todayInIndia() } };
  }
  return filters.status ? { ...filter, status: filters.status } : filter;
}

export async function listDues(
  query: AdminFeeDueListQuery,
): Promise<{ items: AdminFeeDue[]; meta: PageMeta }> {
  const filter = withStatus(await scopeFilter(query), query);
  const [dues, total] = await Promise.all([
    FeeDueModel.find(filter)
      .sort({ dueDate: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    FeeDueModel.countDocuments(filter),
  ]);
  return {
    items: await toAdminDues(dues),
    meta: { page: query.page, limit: query.limit, total },
  };
}

const NOTHING = { count: 0, amount: 0 };

// Counts and sums for each status. The status filter itself is left out on purpose:
// the totals show the whole picture for the chosen branch, course, month and search,
// whichever status the list below them is showing.
export async function dueTotals(query: FeeDueTotalsQuery): Promise<FeeDueTotals> {
  const filter = await scopeFilter(query);
  const today = todayInIndia();
  const rows = await FeeDueModel.aggregate<{
    _id: FeeDue['status'];
    count: number;
    amount: number;
    overdueCount: number;
    overdueAmount: number;
  }>([
    { $match: filter },
    {
      $group: {
        _id: '$status',
        count: { $sum: 1 },
        amount: { $sum: '$amount' },
        // Only meaningful in the "pending" group: the ones past their due date.
        overdueCount: { $sum: { $cond: [{ $lt: ['$dueDate', today] }, 1, 0] } },
        overdueAmount: { $sum: { $cond: [{ $lt: ['$dueDate', today] }, '$amount', 0] } },
      },
    },
  ]);
  const totals: FeeDueTotals = {
    pending: NOTHING,
    submitted: NOTHING,
    paid: NOTHING,
    cancelled: NOTHING,
    overdue: NOTHING,
  };
  for (const row of rows) {
    totals[row._id] = { count: row.count, amount: row.amount };
    if (row._id === 'pending') {
      totals.overdue = { count: row.overdueCount, amount: row.overdueAmount };
    }
  }
  return totals;
}

// "2026-12" moved by some months: -1 gives "2026-11".
function shiftMonth(month: string, by: number): string {
  const [year = 0, monthNo = 1] = month.split('-').map(Number);
  const index = year * 12 + (monthNo - 1) + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

// Month by month: what was asked for, what has come in and what is still open. It
// covers the last `months` months up to this one, and any later month that already has
// dues. Cancelled dues are left out.
export async function feeMonths(query: FeeMonthsQuery): Promise<FeeMonth[]> {
  const thisMonth = todayInIndia().slice(0, 7);
  const firstMonth = shiftMonth(thisMonth, -(query.months - 1));
  const rows = await FeeDueModel.aggregate<{
    _id: string;
    billed: number;
    collected: number;
    dues: number;
  }>([
    {
      $match: {
        month: { $gte: firstMonth },
        status: { $ne: 'cancelled' },
        ...(query.branchId ? { branchId: new Types.ObjectId(query.branchId) } : {}),
      },
    },
    {
      $group: {
        _id: '$month',
        billed: { $sum: '$amount' },
        collected: { $sum: { $cond: [{ $eq: ['$status', 'paid'] }, '$amount', 0] } },
        dues: { $sum: 1 },
      },
    },
  ]);
  const byMonth = new Map(rows.map((row) => [row._id, row]));
  const lastMonth = rows.reduce((latest, row) => (row._id > latest ? row._id : latest), thisMonth);

  const months: FeeMonth[] = [];
  for (let month = firstMonth; month <= lastMonth; month = shiftMonth(month, 1)) {
    const row = byMonth.get(month);
    months.push({
      month,
      billed: row?.billed ?? 0,
      collected: row?.collected ?? 0,
      outstanding: (row?.billed ?? 0) - (row?.collected ?? 0),
      dues: row?.dues ?? 0,
    });
  }
  return months;
}

export async function getDue(id: string): Promise<AdminFeeDue> {
  const due = await FeeDueModel.findById(id).lean();
  if (!due) throw dueNotFound();
  return toAdminDue(due);
}

const notWaiting = (action: string): AppError =>
  new AppError(
    409,
    'DUE_NOT_PENDING',
    `Only a fee that is waiting to be paid can be ${action}. This one has a payment or was cancelled.`,
  );

// Tells the student's open pages, and the admin's, that a due changed.
export function announceDue(due: Pick<StoredDue, '_id' | 'userId' | 'status'>): void {
  const change = { dueId: String(due._id), status: due.status };
  realtime.toUser(String(due.userId), 'payment:updated', change);
  realtime.toAdmins('payment:updated', change);
}

// Changes the amount or the due date. Only while nothing has been paid: once a payment
// is in, the due must stay what the payment was made for.
export async function updateDue(
  id: string,
  input: FeeDueUpdateInput,
  actor: Actor,
): Promise<AdminFeeDue> {
  return withTransaction(async (session) => {
    const before = await FeeDueModel.findById(id).session(session).lean();
    if (!before) throw dueNotFound();
    // The filter repeats the check, so a payment arriving at this very moment wins.
    const due = await FeeDueModel.findOneAndUpdate(
      { _id: id, status: 'pending' },
      {
        $set: {
          amount: input.amount,
          dueDate: input.dueDate,
          // Another fee is counted under the month of its due date.
          ...(before.feeType === 'other' ? { month: input.dueDate.slice(0, 7) } : {}),
        },
      },
      { returnDocument: 'after', session },
    ).lean();
    if (!due) throw notWaiting('changed');

    const changes = [
      before.amount !== due.amount
        ? `the amount from ${formatInr(before.amount)} to ${formatInr(due.amount)}`
        : null,
      before.dueDate !== due.dueDate
        ? `the due date from ${formatIstDate(before.dueDate)} to ${formatIstDate(due.dueDate)}`
        : null,
    ].filter((part): part is string => part !== null);
    if (changes.length > 0) {
      await recordAudit(
        {
          actorId: actor.id,
          action: 'fee_due.updated',
          entity: 'fee_due',
          entityId: id,
          summary: `Changed ${changes.join(' and ')} of "${due.label}".`,
          ip: actor.ip,
        },
        session,
      );
      afterCommit(session, () => announceDue(due));
    }
    return toAdminDue(due, session);
  });
}

export async function cancelDue(
  id: string,
  input: FeeDueCancelInput,
  actor: Actor,
): Promise<AdminFeeDue> {
  return withTransaction(async (session) => {
    const due = await FeeDueModel.findOneAndUpdate(
      { _id: id, status: 'pending' },
      {
        $set: {
          status: 'cancelled',
          // A cancelled monthly fee no longer blocks a new one for that month.
          countsForMonth: false,
          cancelledAt: new Date(),
          cancelReason: input.reason || null,
        },
      },
      { returnDocument: 'after', session },
    ).lean();
    if (!due) {
      if (!(await FeeDueModel.exists({ _id: id }).session(session))) throw dueNotFound();
      throw notWaiting('cancelled');
    }
    await recordAudit(
      {
        actorId: actor.id,
        action: 'fee_due.cancelled',
        entity: 'fee_due',
        entityId: id,
        summary: `Cancelled "${due.label}" (${formatInr(due.amount)})${input.reason ? `: ${input.reason}` : ''}.`,
        ip: actor.ip,
      },
      session,
    );
    afterCommit(session, () => announceDue(due));
    return toAdminDue(due, session);
  });
}

// ---------- A student's own dues ----------
//
// Every function takes the user's id from the login, never from the request, and looks
// for the due by both ids together. Someone else's due is simply "not found".

const OPEN: Array<FeeDue['status']> = ['pending', 'submitted'];
const CLOSED: Array<FeeDue['status']> = ['paid', 'cancelled'];

export async function listMyDues(
  userId: string,
  query: MyFeeDueListQuery,
): Promise<{ items: FeeDueView[]; meta: PageMeta }> {
  const open = query.status === 'open';
  const filter: QueryFilter<FeeDue> = { userId, status: { $in: open ? OPEN : CLOSED } };
  const [dues, total] = await Promise.all([
    FeeDueModel.find(filter)
      // What is due soonest comes first; among finished ones, the newest.
      .sort(open ? { dueDate: 1, _id: 1 } : { dueDate: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean(),
    FeeDueModel.countDocuments(filter),
  ]);
  return {
    items: await toDueViews(dues),
    meta: { page: query.page, limit: query.limit, total },
  };
}

export async function getMyDue(userId: string, id: string): Promise<FeeDueView> {
  const due = await FeeDueModel.findOne({ _id: id, userId }).lean();
  if (!due) throw dueNotFound();
  const latest = await latestPaymentsFor([due._id]);
  return toDueView(due, latest.get(String(due._id)) ?? null);
}

export async function myFeeSummary(userId: string): Promise<MyFeeSummary> {
  const dues = await FeeDueModel.find(
    { userId, status: { $in: OPEN } },
    { status: 1, amount: 1, dueDate: 1 },
  ).lean();
  const today = todayInIndia();
  const toPay = dues.filter((due) => due.status === 'pending');
  return {
    toPay: { count: toPay.length, amount: toPay.reduce((sum, due) => sum + due.amount, 0) },
    overdue: toPay.filter((due) => due.dueDate < today).length,
    beingChecked: dues.length - toPay.length,
    nextDueDate: toPay.reduce<string | null>(
      (earliest, due) => (earliest === null || due.dueDate < earliest ? due.dueDate : earliest),
      null,
    ),
  };
}

// ---------- The QR code ----------

// Finds the file behind /files/fee-dues/:id/qr, after checking that the person asking
// may see it: an admin, or the student the due belongs to. Every refusal is the same
// "not found".
export async function findDueQr(
  id: string,
  viewer: { id: string; role: UserRole },
): Promise<string> {
  const due = await FeeDueModel.findById(id, { userId: 1, upi: 1 }).lean();
  if (!due || (viewer.role !== 'admin' && String(due.userId) !== viewer.id)) {
    throw new AppError(404, 'FILE_NOT_FOUND', 'This file was not found.');
  }
  return qrFilePath(due.upi.qrImage ?? null);
}
