import {
  ACTIVE_APPOINTMENT_STATUSES,
  attendanceStreak,
  DASHBOARD_ACTIVITY_SIZE,
  DASHBOARD_FEE_MONTHS,
  DASHBOARD_LIST_SIZE,
  emptyAttendanceCounts,
  type AdminDashboard,
  type AppointmentStatus,
  type DashboardMaterial,
  type StudentDashboard,
} from '@study-shack/shared';
import { istDateOf, istDayEnd, istMoment } from '../../lib/dates.js';
import { AppointmentModel } from '../appointments/appointment.model.js';
import { listMyAppointments } from '../appointments/appointment.service.js';
import {
  attendanceByBranch,
  attendanceSummary,
  myAttendance,
} from '../attendance/attendance.service.js';
import { listAuditLogs } from '../audit/audit.service.js';
import { BranchModel } from '../branches/branch.model.js';
import { MaterialModel } from '../courses/material.model.js';
import { dueTotals, feeMonths, listMyDues, myFeeSummary } from '../fees/fee-due.service.js';
import {
  adminQueueCounts,
  listInbox,
  unreadCountOf,
} from '../notifications/notification.service.js';
import { listMyCourses } from '../students/portal.service.js';
import { StudentModel } from '../students/student.model.js';
import { studentNotFound } from '../students/student.views.js';
import { UserModel } from '../users/user.model.js';

// The two dashboards. Nothing is counted here in a way of its own: every figure comes
// from the function that feeds the screen it links to (the fee summary, the attendance
// overview, the queue counts, the audit log), so a dashboard cannot disagree with the
// list behind it. The few queries written here are plain counts that those screens
// do not have yet, and the tests compare each with its list.

// Sorts names as people expect: "Sector 9" comes before "Sector 17".
const byName = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

// ---------- Student ----------

// The newest study material across the student's current courses.
async function latestMaterials(userId: string): Promise<DashboardMaterial[]> {
  const courses = await listMyCourses(userId);
  const nameById = new Map(courses.map((course) => [course.id, course.name]));
  const materials = await MaterialModel.find(
    { courseId: { $in: courses.map((course) => course.id) } },
    { courseId: 1, title: 1, links: 1, images: 1, createdAt: 1 },
  )
    .sort({ createdAt: -1, _id: -1 })
    .limit(DASHBOARD_LIST_SIZE)
    .lean();
  return materials.map((material) => ({
    id: String(material._id),
    courseId: String(material.courseId),
    courseName: nameById.get(String(material.courseId)) ?? '',
    title: material.title,
    links: material.links.length,
    photos: material.images.length,
    createdAt: material.createdAt.toISOString(),
  }));
}

// The signed-in student's dashboard. The student is found from the login, never from
// an id in the request.
export async function studentDashboard(
  userId: string,
  now: Date = new Date(),
): Promise<StudentDashboard> {
  const student = await StudentModel.findOne({ userId }, { branchId: 1 }).lean();
  if (!student) throw studentNotFound();

  const [branch, summary, openDues, attendance, unread, inbox, materials, appointments] =
    await Promise.all([
      BranchModel.findById(student.branchId, { name: 1, 'address.city': 1 }).lean(),
      myFeeSummary(userId),
      // The open dues come soonest first; a student never has more than a handful.
      listMyDues(userId, { status: 'open', page: 1, limit: 100 }),
      myAttendance(userId, {}),
      unreadCountOf(userId),
      listInbox(userId, { page: 1, limit: DASHBOARD_LIST_SIZE }),
      latestMaterials(userId),
      listMyAppointments(userId, now),
    ]);

  const nextDue = openDues.items.find((due) => due.status === 'pending');
  const upcoming = appointments
    .filter(
      (appointment) =>
        ACTIVE_APPOINTMENT_STATUSES.includes(appointment.status) &&
        Date.parse(appointment.startAt) > now.getTime(),
    )
    .sort((a, b) => a.startAt.localeCompare(b.startAt));

  return {
    branch: branch
      ? { id: String(branch._id), name: branch.name, city: branch.address.city }
      : null,
    fees: {
      summary,
      next: nextDue
        ? {
            id: nextDue.id,
            label: nextDue.label,
            amount: nextDue.amount,
            dueDate: nextDue.dueDate,
            overdue: nextDue.overdue,
          }
        : null,
    },
    attendance: {
      last30: attendance.last30,
      months: attendance.months,
      streak: attendanceStreak(attendance.days.map((day) => day.status).reverse()),
    },
    unread,
    notifications: inbox.items,
    materials,
    nextAppointment: upcoming[0] ?? null,
  };
}

// ---------- Admin ----------

// Today's bookings, counted by what became of them.
async function appointmentsOn(day: string): Promise<AdminDashboard['queues']['appointmentsToday']> {
  const rows = await AppointmentModel.aggregate<{ _id: AppointmentStatus; count: number }>([
    { $match: { startAt: { $gte: istMoment(day), $lt: istDayEnd(day) } } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);
  const count = (status: AppointmentStatus): number =>
    rows.find((row) => row._id === status)?.count ?? 0;
  return {
    total: rows.reduce((sum, row) => sum + row.count, 0),
    active: ACTIVE_APPOINTMENT_STATUSES.reduce((sum, status) => sum + count(status), 0),
    toConfirm: count('pending'),
    cancelled: count('cancelled'),
  };
}

// How many students with an active login each branch has.
async function activeStudentsByBranch(): Promise<Map<string, number>> {
  const activeUsers = await UserModel.distinct('_id', { role: 'student', status: 'active' });
  const rows = await StudentModel.aggregate<{ _id: unknown; students: number }>([
    { $match: { userId: { $in: activeUsers } } },
    { $group: { _id: '$branchId', students: { $sum: 1 } } },
  ]);
  return new Map(rows.map((row) => [String(row._id), row.students]));
}

export async function adminDashboard(now: Date = new Date()): Promise<AdminDashboard> {
  const today = istDateOf(now);
  const month = { from: `${today.slice(0, 7)}-01`, to: today };

  const [
    queues,
    totals,
    appointmentsToday,
    fees,
    overall,
    byBranch,
    studentsByBranch,
    branches,
    activity,
  ] = await Promise.all([
    adminQueueCounts(),
    dueTotals({}),
    appointmentsOn(today),
    feeMonths({ months: DASHBOARD_FEE_MONTHS }),
    attendanceSummary({ groupBy: 'student', sort: 'name', ...month }),
    attendanceByBranch(month),
    activeStudentsByBranch(),
    BranchModel.find({}, { name: 1, 'address.city': 1, isActive: 1 }).lean(),
    listAuditLogs({ page: 1, limit: DASHBOARD_ACTIVITY_SIZE }),
  ]);

  // A closed branch is listed only while it still has something to show.
  const listed = branches
    .map((branch) => ({
      branchId: String(branch._id),
      branchName: branch.name,
      city: branch.address.city,
      isActive: branch.isActive,
    }))
    .sort((a, b) => byName.compare(a.branchName, b.branchName));

  return {
    today,
    queues: {
      registrations: queues.registrations,
      payments: queues.payments,
      messages: queues.messages,
      overdue: totals.overdue,
      appointmentsToday,
    },
    fees,
    attendance: {
      ...month,
      overall: { counts: overall.counts, percent: overall.percent },
      branches: listed
        .filter((branch) => branch.isActive || byBranch.has(branch.branchId))
        .map((branch) => ({
          branchId: branch.branchId,
          branchName: branch.branchName,
          ...(byBranch.get(branch.branchId) ?? {
            counts: emptyAttendanceCounts(),
            percent: null,
          }),
        })),
    },
    students: {
      total: [...studentsByBranch.values()].reduce((sum, count) => sum + count, 0),
      branches: listed
        .filter((branch) => branch.isActive || studentsByBranch.has(branch.branchId))
        .map((branch) => ({
          branchId: branch.branchId,
          branchName: branch.branchName,
          city: branch.city,
          students: studentsByBranch.get(branch.branchId) ?? 0,
        })),
    },
    activity: activity.items,
  };
}
