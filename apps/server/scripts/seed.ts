// Fills the database with DEMO data, so every screen has something to show:
//
//   - the seven demo branches, with appointment hours
//   - courses and study material
//   - about 40 students with six months of attendance and fees in every status
//   - registrations waiting for an answer, appointments and contact messages in
//     every status, notifications, rules and the UPI details
//
// Run it with `npm run seed`.
//
// IT WIPES THE DATABASE FIRST. Everything in it is deleted (only the saved map
// look-ups are kept), and the admin login is made again from the ADMIN_ values in .env.
// It refuses to run when NODE_ENV is "production" unless it is given `--force`.
//
// Every name, phone number, address and payment below is made up. The email addresses
// end in example.com, which can never receive mail, and the UPI ID is not a real one.
// Running it twice on the same day gives the same data: the "random" choices come from
// a fixed starting number.
import mongoose, { Types } from 'mongoose';
import {
  buildCourseName,
  courseNameKey,
  monthlyFeeLabel,
  type AppointmentPurpose,
  type AppointmentRelation,
  type AppointmentStatus,
  type AttendanceStatus,
  type ContactStatus,
  type FeeDueStatus,
  type PaymentMode,
  type PaymentStatus,
} from '@study-shack/shared';
import { connectDatabase, disconnectDatabase } from '../src/config/db.js';
import { getEnv, loadDotEnvFile } from '../src/config/env.js';
import {
  addDays,
  DAY_MS,
  formatIstDate,
  formatIstDateTime,
  HOUR_MS,
  istDateOf,
  istMoment,
  MINUTE_MS,
  weekdayOf,
} from '../src/lib/dates.js';
import { formatInr } from '../src/lib/money.js';
import { hashPassword } from '../src/lib/password.js';
import {
  AppointmentModel,
  type Appointment,
} from '../src/modules/appointments/appointment.model.js';
import { AttendanceModel, type Attendance } from '../src/modules/attendance/attendance.model.js';
import { AuditLogModel, type AuditLog } from '../src/modules/audit/audit-log.model.js';
import { BranchModel } from '../src/modules/branches/branch.model.js';
import {
  ContactMessageModel,
  type ContactMessage,
} from '../src/modules/contact/contact-message.model.js';
import { CourseModel, type Course } from '../src/modules/courses/course.model.js';
import { MaterialModel, type Material } from '../src/modules/courses/material.model.js';
import { FeeDueModel, type FeeDue } from '../src/modules/fees/fee-due.model.js';
import { PaymentModel, type Payment } from '../src/modules/fees/payment.model.js';
import {
  InboxModel,
  NotificationModel,
  type InboxItem,
  type Notification,
  type StoredAudience,
} from '../src/modules/notifications/notification.model.js';
import { RuleModel, type Rule } from '../src/modules/rules/rule.model.js';
import { SettingsModel } from '../src/modules/settings/settings.model.js';
import { CounterModel } from '../src/modules/students/counter.model.js';
import { EnrollmentModel, type Enrollment } from '../src/modules/students/enrollment.model.js';
import { StudentModel, type Student } from '../src/modules/students/student.model.js';
import { UserModel, type User } from '../src/modules/users/user.model.js';
import { upsertAdminLogin } from './admin-login.js';
import { addDemoBranches, DEMO_HOURS } from './demo-branches.js';

// Every demo student signs in with this password.
const DEMO_PASSWORD = 'StudyShack@123';
// How far back the attendance and the fees go, this month included.
const HISTORY_MONTHS = 6;
// Saved map look-ups are kept: they are not demo data, and asking again costs the
// free map service a request each.
const KEPT_COLLECTIONS = new Set(['geocodecaches']);

type WithId<T> = T & { _id: Types.ObjectId };
const newId = (): Types.ObjectId => new Types.ObjectId();

// ---------- "Random" choices that come out the same on every run ----------

// A small pseudo-random generator (mulberry32). From one starting number it always
// gives the same series, so the demo data does not change from run to run.
function randomSource(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}
const random = randomSource(20261208);
// A whole number from `min` to `max`, both included.
const between = (min: number, max: number): number => min + Math.floor(random() * (max - min + 1));
const pick = <T>(list: ReadonlyArray<T>, index: number): T => {
  const item = list[index % list.length];
  if (item === undefined) throw new Error('Tried to pick from an empty list.');
  return item;
};

// ---------- Dates ----------

// "2026-12" moved by a number of months: -1 gives "2026-11".
function shiftMonth(period: string, months: number): string {
  const year = Number(period.slice(0, 4));
  const month = Number(period.slice(5, 7));
  const moved = new Date(Date.UTC(year, month - 1 + months, 1));
  return moved.toISOString().slice(0, 7);
}
const dayIn = (period: string, day: number): string => `${period}-${String(day).padStart(2, '0')}`;
const earlierOf = (first: Date, second: Date): Date => (first < second ? first : second);
const laterOf = (first: Date, second: Date): Date => (first > second ? first : second);
const earlierDay = (first: string, second: string): string => (first < second ? first : second);
const laterDay = (first: string, second: string): string => (first > second ? first : second);

// ---------- The made-up people ----------

const FIRST_NAMES = [
  'Riya',
  'Arjun',
  'Simran',
  'Kabir',
  'Ananya',
  'Rohan',
  'Mehak',
  'Aditya',
  'Jasleen',
  'Vivaan',
  'Navya',
  'Harman',
  'Ishita',
  'Karan',
  'Tanvi',
  'Yuvraj',
  'Diya',
  'Manav',
  'Gurleen',
  'Aarav',
  'Sana',
  'Dhruv',
  'Prisha',
  'Armaan',
  'Kiara',
  'Nikhil',
  'Avni',
  'Sahil',
  'Mira',
  'Reyansh',
  'Palak',
  'Ishaan',
  'Zoya',
  'Parth',
  'Anika',
  'Tejas',
  'Rhea',
  'Samar',
  'Myra',
  'Lakshay',
  'Trisha',
  'Dev',
  'Sara',
  'Ayaan',
  'Naina',
] as const;
const LAST_NAMES = [
  'Sharma',
  'Verma',
  'Kaur',
  'Singh',
  'Gupta',
  'Mehta',
  'Sandhu',
  'Bansal',
  'Gill',
  'Kapoor',
  'Arora',
  'Dhillon',
  'Malhotra',
  'Chopra',
  'Bhatia',
] as const;
const FATHERS = ['Rajesh', 'Anil', 'Vikram', 'Sanjay', 'Deepak', 'Gurpreet', 'Manoj'] as const;
const MOTHERS = ['Sunita', 'Neha', 'Pooja', 'Ritu', 'Kavita', 'Harleen', 'Anjali'] as const;
const SCHOOLS = [
  'Greenfield Public School',
  'Sunrise Model School',
  'Lotus Valley School',
  'Hillview Convent School',
  'Maple Leaf Senior Secondary School',
] as const;

// What each demo branch teaches, and how many demo students it gets.
const BRANCH_PLANS: ReadonlyArray<{
  name: string;
  students: number;
  classes: ReadonlyArray<readonly [board: string, classLevel: string]>;
}> = [
  {
    name: 'Sector 17',
    students: 8,
    classes: [
      ['CBSE', '10'],
      ['CBSE', '9'],
      ['ICSE', '10'],
      ['CBSE', '12'],
    ],
  },
  {
    name: 'Sector 35',
    students: 6,
    classes: [
      ['CBSE', '10'],
      ['ICSE', '9'],
      ['CBSE', '8'],
    ],
  },
  {
    name: 'Manimajra',
    students: 5,
    classes: [
      ['CBSE', '9'],
      ['CBSE', '8'],
    ],
  },
  {
    name: 'Phase 7',
    students: 6,
    classes: [
      ['PSEB', '10'],
      ['CBSE', '10'],
      ['PSEB', '8'],
    ],
  },
  {
    name: 'Sector 70',
    students: 5,
    classes: [
      ['CBSE', '9'],
      ['PSEB', '10'],
    ],
  },
  {
    name: 'Sector 11',
    students: 5,
    classes: [
      ['CBSE', '10'],
      ['ICSE', '10'],
      ['CBSE', '8'],
    ],
  },
  {
    name: 'Mamun',
    students: 5,
    classes: [
      ['PSEB', '10'],
      ['PSEB', '8'],
      ['CBSE', '9'],
    ],
  },
];

const COURSE_PLANS: ReadonlyArray<readonly [board: string, classLevel: string, subject: string]> = [
  ['CBSE', '10', 'Mathematics'],
  ['CBSE', '10', 'Science'],
  ['CBSE', '9', 'Mathematics'],
  ['CBSE', '9', 'Science'],
  ['CBSE', '8', 'Mathematics'],
  ['CBSE', '12', 'Physics'],
  ['ICSE', '10', 'Mathematics'],
  ['ICSE', '9', 'English'],
  ['PSEB', '10', 'Mathematics'],
  ['PSEB', '8', 'Science'],
];

// The monthly fee of one course, in paise, by class.
const FEE_BY_CLASS: Readonly<Record<string, number>> = {
  '8': 120000,
  '9': 150000,
  '10': 180000,
  '12': 250000,
};
const EXAM_FEE = 50000;

const RULES: ReadonlyArray<{ title: string; body: string; isActive?: boolean }> = [
  {
    title: 'Be on time for every class',
    body: 'Class starts on the hour. If you will be late or away, ask a parent to message the academy before the class.',
  },
  {
    title: 'Finish your homework before the next class',
    body: 'Homework is checked at the start of each class. Bring your notebook even when you could not finish.',
  },
  {
    title: 'Phones stay in your bag',
    body: 'Keep your phone on silent and in your bag during class. Ask the teacher if you need to make a call.',
  },
  {
    title: 'Pay the monthly fee by the 10th',
    body: 'Pay by UPI and enter the transaction ID on the Fees page, or pay in cash at your branch. You get a receipt either way.',
  },
  {
    title: 'Tests are held on the last Saturday of the month',
    body: 'A student who misses a test for a good reason can take it in the week after.',
  },
  {
    title: 'Look after the classroom',
    body: 'Leave your desk clean, and tell the teacher if something is broken.',
  },
  {
    title: 'Parents can book a meeting with the teacher',
    body: 'Use "Book a visit" on the website or the Appointments page. Meetings are 30 minutes.',
    isActive: false,
  },
];

// ---------- The seed ----------

interface DemoStudent {
  index: number;
  userId: Types.ObjectId;
  studentId: Types.ObjectId;
  name: string;
  username: string;
  branchId: Types.ObjectId;
  branchName: string;
  board: string;
  classLevel: string;
  startDate: string;
}

interface DemoBranchRow {
  _id: Types.ObjectId;
  name: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
}

async function wipe(): Promise<number> {
  const database = mongoose.connection.db;
  if (!database) throw new Error('The database is not connected.');
  let removed = 0;
  for (const collection of await database.collections()) {
    if (KEPT_COLLECTIONS.has(collection.collectionName)) continue;
    const result = await collection.deleteMany({});
    removed += result.deletedCount;
  }
  return removed;
}

async function main(): Promise<void> {
  loadDotEnvFile();
  const env = getEnv();
  if (env.NODE_ENV === 'production' && !process.argv.includes('--force')) {
    throw new Error(
      'The seed deletes everything in the database, so it does not run in production. ' +
        'If that is truly what you want, run it again with --force.',
    );
  }

  await connectDatabase(env.MONGODB_URI);
  try {
    const removed = await wipe();
    // Indexes first, so the rules they keep (one username, one receipt number, one
    // attendance mark per day) hold for the demo data too.
    await Promise.all(
      [
        UserModel,
        StudentModel,
        EnrollmentModel,
        CourseModel,
        MaterialModel,
        AttendanceModel,
        FeeDueModel,
        PaymentModel,
        AppointmentModel,
        ContactMessageModel,
        NotificationModel,
        InboxModel,
        RuleModel,
        SettingsModel,
        CounterModel,
        AuditLogModel,
      ].map((model) => model.init()),
    );

    const now = new Date();
    const today = istDateOf(now);
    const yesterday = addDays(today, -1);
    const thisMonth = today.slice(0, 7);
    // Oldest first: five months ago up to this month.
    const months = Array.from({ length: HISTORY_MONTHS }, (_, index) =>
      shiftMonth(thisMonth, index - (HISTORY_MONTHS - 1)),
    );
    const monthAt = (offset: number): string => shiftMonth(thisMonth, offset);
    const historyStart = dayIn(monthAt(-(HISTORY_MONTHS - 1)), 1);

    // ----- The admin and the branches -----
    const { admin } = await upsertAdminLogin();
    const adminId = admin._id;
    await addDemoBranches();
    const branchRows = await BranchModel.find({}, { name: 1, address: 1 }).lean();
    const branches = new Map<string, DemoBranchRow>(
      branchRows.map((row) => [
        row.name,
        {
          _id: row._id,
          name: row.name,
          area: row.address.area,
          city: row.address.city,
          state: row.address.state,
          pincode: row.address.pincode,
        },
      ]),
    );
    const branchOf = (name: string): DemoBranchRow => {
      const found = branches.get(name);
      if (!found) throw new Error(`The demo branch "${name}" is missing.`);
      return found;
    };

    // ----- Courses and study material -----
    const courseCreatedAt = istMoment(addDays(historyStart, -10), '11:00');
    const courses: Array<WithId<Course>> = COURSE_PLANS.map(([board, classLevel, subject]) => {
      const name = buildCourseName(board, classLevel, subject);
      return {
        _id: newId(),
        board,
        classLevel,
        subject,
        name,
        nameKey: courseNameKey(name),
        description: `Demo course. ${subject} for class ${classLevel} (${board}), three classes a week.`,
        branchIds: BRANCH_PLANS.filter((plan) =>
          plan.classes.some(([b, c]) => b === board && c === classLevel),
        ).map((plan) => branchOf(plan.name)._id),
        status: 'active',
        createdAt: courseCreatedAt,
        updatedAt: courseCreatedAt,
      };
    });
    const archivedName = buildCourseName('CBSE', '7', 'Mathematics');
    courses.push({
      _id: newId(),
      board: 'CBSE',
      classLevel: '7',
      subject: 'Mathematics',
      name: archivedName,
      nameKey: courseNameKey(archivedName),
      description: 'Demo course. No longer offered, kept to show an archived course.',
      branchIds: [branchOf('Sector 17')._id],
      status: 'archived',
      createdAt: courseCreatedAt,
      updatedAt: courseCreatedAt,
    });
    await CourseModel.insertMany(courses, { timestamps: false });
    const activeCourses = courses.filter((course) => course.status === 'active');
    // A course meets three days a week: Monday, Wednesday and Friday, or Tuesday,
    // Thursday and Saturday. Weekday 0 is Sunday.
    const classDays = new Map<string, ReadonlySet<number>>(
      activeCourses.map((course, index) => [
        String(course._id),
        new Set(index % 2 === 0 ? [1, 3, 5] : [2, 4, 6]),
      ]),
    );

    const boardSite: Readonly<Record<string, { label: string; url: string }>> = {
      CBSE: { label: 'CBSE website', url: 'https://www.cbse.gov.in/' },
      ICSE: { label: 'CISCE website', url: 'https://www.cisce.org/' },
      PSEB: { label: 'PSEB website', url: 'https://www.pseb.ac.in/' },
    };
    const materials: Array<WithId<Material>> = activeCourses.flatMap((course, index) => {
      const posts: Array<{ title: string; description: string; daysAgo: number; pinned: boolean }> =
        [
          {
            title: 'How this course runs',
            description:
              'Three classes a week. Bring your textbook and one notebook for this subject. A test is held on the last Saturday of each month.',
            daysAgo: 150,
            pinned: true,
          },
          {
            title: `${course.subject}: revision notes, term 1`,
            description:
              'Read these before the next class. The questions at the end are the homework for this week.',
            daysAgo: 40 + index * 3,
            pinned: false,
          },
          {
            title: `${course.subject}: practice worksheet`,
            description:
              'Twenty questions, easy to hard. Try them all without looking at the answers first.',
            daysAgo: 2 + index,
            pinned: false,
          },
        ];
      const boardLink = boardSite[course.board];
      const site = boardLink ? [boardLink] : [];
      return posts.map((post): WithId<Material> => {
        const at = new Date(now.getTime() - post.daysAgo * DAY_MS);
        return {
          _id: newId(),
          courseId: course._id,
          title: post.title,
          description: post.description,
          links: [{ label: 'NCERT textbooks', url: 'https://ncert.nic.in/textbook.php' }, ...site],
          images: [],
          pinned: post.pinned,
          createdBy: adminId,
          createdAt: at,
          updatedAt: at,
        };
      });
    });
    await MaterialModel.insertMany(materials, { timestamps: false });

    // ----- Students -----
    const passwordHash = await hashPassword(DEMO_PASSWORD);
    const users: Array<WithId<User>> = [];
    const studentDocs: Array<WithId<Student>> = [];
    const enrollments: Array<WithId<Enrollment>> = [];
    const students: DemoStudent[] = [];
    const admissionSeq = new Map<string, number>();

    const personAt = (index: number) => {
      const first = pick(FIRST_NAMES, index);
      const last = pick(LAST_NAMES, index * 7 + 3);
      const isFather = index % 2 === 0;
      const parentFirst = isFather ? pick(FATHERS, index) : pick(MOTHERS, index);
      const username = `${first}.${last}`.toLowerCase();
      return {
        name: `${first} ${last}`,
        username,
        email: `${username}@example.com`,
        phone: String(9000001000 + index),
        parent: {
          name: `${parentFirst} ${last}`,
          relation: isFather ? ('father' as const) : ('mother' as const),
          phone: String(9000002000 + index),
          email: `${parentFirst}.${last}`.toLowerCase() + '@example.com',
        },
      };
    };

    const addStudent = (input: {
      index: number;
      branchName: string;
      board: string;
      classLevel: string;
      userStatus: User['status'];
      registeredAt: Date;
      approvedAt: Date | null;
      rejectReason?: string;
    }): DemoStudent => {
      const person = personAt(input.index);
      const branch = branchOf(input.branchName);
      const userId = newId();
      const studentId = newId();
      const birthYear = Number(today.slice(0, 4)) - 5 - Number(input.classLevel);
      let admissionNo: string | undefined;
      if (input.approvedAt) {
        const year = istDateOf(input.approvedAt).slice(0, 4);
        const seq = (admissionSeq.get(year) ?? 0) + 1;
        admissionSeq.set(year, seq);
        admissionNo = `SS-${year}-${String(seq).padStart(4, '0')}`;
      }
      users.push({
        _id: userId,
        role: 'student',
        username: person.username,
        passwordHash,
        name: person.name,
        email: person.email,
        phone: person.phone,
        status: input.userStatus,
        mustChangePassword: false,
        failedLogins: 0,
        lockedUntil: null,
        lastLoginAt: null,
        passwordChangedAt: input.registeredAt,
        preferences: { theme: 'system', reduceMotion: false },
        createdAt: input.registeredAt,
        updatedAt: input.approvedAt ?? input.registeredAt,
      });
      studentDocs.push({
        _id: studentId,
        userId,
        branchId: branch._id,
        ...(admissionNo ? { admissionNo } : {}),
        board: input.board,
        classLevel: input.classLevel,
        school: pick(SCHOOLS, input.index),
        dateOfBirth: dayIn(
          `${birthYear}-${String(between(1, 12)).padStart(2, '0')}`,
          between(1, 28),
        ),
        subjects: '',
        photo: null,
        address: {
          line1: `House ${100 + input.index}, Street ${1 + (input.index % 9)}`,
          area: branch.area,
          city: branch.city,
          state: branch.state,
          pincode: branch.pincode,
        },
        parent: person.parent,
        rejectReason: input.rejectReason ?? null,
        approvedAt: input.approvedAt,
        approvedBy: input.approvedAt ? adminId : null,
        createdAt: input.registeredAt,
        updatedAt: input.approvedAt ?? input.registeredAt,
      });
      return {
        index: input.index,
        userId,
        studentId,
        name: person.name,
        username: person.username,
        branchId: branch._id,
        branchName: branch.name,
        board: input.board,
        classLevel: input.classLevel,
        startDate: '',
      };
    };

    const enroll = (student: DemoStudent, startDate: string, endDate: string | null): void => {
      const at = istMoment(startDate, '11:30');
      for (const course of activeCourses) {
        if (course.board !== student.board || course.classLevel !== student.classLevel) continue;
        enrollments.push({
          _id: newId(),
          studentId: student.studentId,
          courseId: course._id,
          branchId: student.branchId,
          monthlyFee: FEE_BY_CLASS[course.classLevel] ?? 150000,
          startDate,
          endDate,
          isActive: endDate === null,
          createdAt: at,
          updatedAt: endDate ? istMoment(endDate, '18:00') : at,
        });
      }
      student.startDate = startDate;
    };

    // The forty students with a working login. Most joined when the history starts;
    // some joined later, so their lists and fees start later too.
    let nextIndex = 0;
    for (const plan of BRANCH_PLANS) {
      for (let place = 0; place < plan.students; place += 1) {
        const index = nextIndex;
        nextIndex += 1;
        const [board, classLevel] = pick(plan.classes, place);
        const startDate =
          index % 9 === 8
            ? dayIn(monthAt(-1), 5)
            : index % 6 === 4
              ? dayIn(monthAt(-3), 10)
              : historyStart;
        const approvedAt = istMoment(addDays(startDate, -3), '11:00');
        const student = addStudent({
          index,
          branchName: plan.name,
          board,
          classLevel,
          userStatus: 'active',
          registeredAt: new Date(approvedAt.getTime() - 2 * DAY_MS),
          approvedAt,
        });
        enroll(student, startDate, null);
        students.push(student);
      }
    }
    const activeCount = students.length;

    // One student who left: the login is disabled and the course has an end date.
    const leftOn = dayIn(monthAt(-2), 28);
    const leaver = addStudent({
      index: nextIndex++,
      branchName: 'Sector 35',
      board: 'CBSE',
      classLevel: '10',
      userStatus: 'disabled',
      registeredAt: istMoment(addDays(historyStart, -5), '10:00'),
      approvedAt: istMoment(addDays(historyStart, -3), '11:00'),
    });
    enroll(leaver, historyStart, leftOn);

    // Three registrations waiting for an answer, and one that was turned down.
    const waiting: DemoStudent[] = [
      ['Sector 17', 'CBSE', '9', 5],
      ['Phase 7', 'PSEB', '10', 26],
      ['Mamun', 'PSEB', '8', 50],
    ].map(([branchName, board, classLevel, hoursAgo]) =>
      addStudent({
        index: nextIndex++,
        branchName: String(branchName),
        board: String(board),
        classLevel: String(classLevel),
        userStatus: 'pending',
        registeredAt: new Date(now.getTime() - Number(hoursAgo) * HOUR_MS),
        approvedAt: null,
      }),
    );
    addStudent({
      index: nextIndex++,
      branchName: 'Sector 11',
      board: 'ICSE',
      classLevel: '10',
      userStatus: 'rejected',
      registeredAt: new Date(now.getTime() - 12 * DAY_MS),
      approvedAt: null,
      rejectReason:
        'This class is full at Sector 11 for now. We will write to you when a seat opens.',
    });

    await UserModel.insertMany(users, { timestamps: false });
    await StudentModel.insertMany(studentDocs, { timestamps: false });
    await EnrollmentModel.insertMany(enrollments, { timestamps: false });

    // ----- Attendance: every class day from the start of each course to yesterday -----
    const holidays = new Set(['01-26', '08-15', '10-02']);
    const attendance: Array<WithId<Attendance>> = [];
    const everyone = [...students, leaver];
    for (const student of everyone) {
      // How reliably this student comes. One in each ten is often away.
      const reliability =
        student.index === 0 ? 0.97 : student.index % 10 === 9 ? 0.68 : 0.86 + random() * 0.12;
      for (const enrollment of enrollments) {
        if (!enrollment.studentId.equals(student.studentId)) continue;
        const days = classDays.get(String(enrollment.courseId));
        if (!days) continue;
        const lastDay = earlierDay(enrollment.endDate ?? yesterday, yesterday);
        // The first student's last three weeks are spotless, to show a long run.
        const spotlessFrom = student.index === 0 ? addDays(today, -21) : '9999-12-31';
        for (let date = enrollment.startDate; date <= lastDay; date = addDays(date, 1)) {
          if (!days.has(weekdayOf(date)) || holidays.has(date.slice(5))) continue;
          const roll = random();
          let status: AttendanceStatus = 'present';
          if (date < spotlessFrom) {
            if (roll > reliability)
              status = roll > reliability + (1 - reliability) * 0.75 ? 'excused' : 'absent';
            else if (roll < 0.05) status = 'late';
          }
          const at = istMoment(date, '19:30');
          attendance.push({
            _id: newId(),
            branchId: enrollment.branchId,
            courseId: enrollment.courseId,
            studentId: enrollment.studentId,
            date,
            status,
            markedBy: adminId,
            createdAt: at,
            updatedAt: at,
          });
        }
      }
    }
    await AttendanceModel.insertMany(attendance, { timestamps: false });

    // ----- Fees -----
    const upi = {
      id: 'studyshack.demo@example',
      payeeName: 'The Study Shack (demo)',
      qrImage: null,
    };
    const dues: Array<WithId<FeeDue>> = [];
    const payments: Array<WithId<Payment>> = [];
    const notifications: Array<WithId<Notification>> = [];
    const inbox: Array<WithId<InboxItem>> = [];
    let transactionSeq = 0;
    const nextTransactionId = (): string => {
      transactionSeq += 1;
      return String(430000000000 + transactionSeq * 7919 + between(0, 999));
    };
    const everyStudent: StoredAudience = { type: 'all', label: 'Everyone', ids: [] };

    const addPayment = (input: {
      due: WithId<FeeDue>;
      mode: PaymentMode;
      status: PaymentStatus;
      paidOn: string;
      sentAt: Date;
      answeredAt: Date | null;
      rejectReason?: string;
    }): WithId<Payment> => {
      const isUpi = input.mode === 'upi';
      const payment: WithId<Payment> = {
        _id: newId(),
        feeDueId: input.due._id,
        studentId: input.due.studentId,
        userId: input.due.userId,
        branchId: input.due.branchId,
        label: input.due.label,
        amount: input.due.amount,
        mode: input.mode,
        transactionId: isUpi ? nextTransactionId() : null,
        // A rejected payment gives its transaction ID back, so it can be sent again.
        holdsTxnId: isUpi && input.status !== 'rejected',
        paidOn: input.paidOn,
        screenshot: null,
        note: '',
        status: input.status,
        rejectReason: input.rejectReason ?? null,
        verifiedBy: input.answeredAt ? adminId : null,
        verifiedAt: input.status === 'verified' ? input.answeredAt : null,
        createdAt: input.sentAt,
        updatedAt: input.answeredAt ?? input.sentAt,
      };
      payments.push(payment);
      return payment;
    };

    // Marks a due as paid, by UPI or in cash, on a day of the teacher's choosing.
    const settle = (due: WithId<FeeDue>, student: DemoStudent, paidOn: string): void => {
      const mode: PaymentMode = student.index % 4 === 0 ? 'cash' : 'upi';
      const sentAt = earlierOf(istMoment(paidOn, '20:15'), new Date(now.getTime() - 3 * HOUR_MS));
      const verifiedAt =
        mode === 'cash'
          ? sentAt
          : earlierOf(new Date(sentAt.getTime() + 14 * HOUR_MS), new Date(now.getTime() - HOUR_MS));
      const payment = addPayment({
        due,
        mode,
        status: 'verified',
        paidOn,
        sentAt,
        answeredAt: verifiedAt,
      });
      due.status = 'paid';
      due.paidAt = verifiedAt;
      due.paymentId = payment._id;
      due.updatedAt = verifiedAt;
    };

    // What became of the monthly fee of one student, by how many months ago it was.
    const fateOf = (student: DemoStudent, offset: number): FeeDueStatus | 'rejected' => {
      const { index } = student;
      if (offset === 0) {
        if (index === 0) return 'pending';
        if (index === 2) return 'rejected';
        if (index % 5 === 0) return 'paid';
        if (index % 5 === 1) return 'submitted';
        return 'pending';
      }
      if (offset === -1) {
        if (index % 10 === 3) return 'pending';
        if (index % 10 === 6) return 'submitted';
        return 'paid';
      }
      if (offset === -2 && index % 13 === 7) return 'pending';
      if (offset === -3 && index === 11) return 'cancelled';
      return 'paid';
    };

    for (const [position, month] of months.entries()) {
      const offset = position - (HISTORY_MONTHS - 1);
      const dueDate = dayIn(month, 10);
      const sentAt = istMoment(dayIn(month, 1), '10:00');
      const label = monthlyFeeLabel(month);
      const reminderId = newId();
      let recipients = 0;

      for (const student of everyone) {
        // Whoever was enrolled by the middle of the month is asked for that month.
        const amount = enrollments
          .filter(
            (enrollment) =>
              enrollment.studentId.equals(student.studentId) &&
              enrollment.startDate <= dayIn(month, 15) &&
              (!enrollment.endDate || enrollment.endDate >= dayIn(month, 1)),
          )
          .reduce((sum, enrollment) => sum + enrollment.monthlyFee, 0);
        if (amount === 0) continue;

        const fate = student === leaver ? 'paid' : fateOf(student, offset);
        const due: WithId<FeeDue> = {
          _id: newId(),
          studentId: student.studentId,
          userId: student.userId,
          branchId: student.branchId,
          feeType: 'monthly',
          period: month,
          month,
          label,
          amount,
          dueDate,
          message: '',
          upi,
          reminderId,
          status: 'pending',
          countsForMonth: true,
          paidAt: null,
          paymentId: null,
          lastRemindedAt: sentAt,
          cancelledAt: null,
          cancelReason: null,
          createdBy: adminId,
          createdAt: sentAt,
          updatedAt: sentAt,
        };

        if (fate === 'paid') {
          // In an old month, some time between the 3rd and the 12th; this month, by today.
          const paidOn =
            offset === 0
              ? earlierDay(dayIn(month, between(1, 9)), today)
              : dayIn(month, between(3, 12));
          settle(due, student, paidOn);
        } else if (fate === 'submitted') {
          const paidOn = laterDay(dayIn(month, 1), addDays(today, -between(0, 1)));
          const reportedAt = laterOf(
            sentAt,
            new Date(now.getTime() - between(2, 20) * HOUR_MS - between(0, 59) * MINUTE_MS),
          );
          const payment = addPayment({
            due,
            mode: 'upi',
            status: 'submitted',
            paidOn,
            sentAt: reportedAt,
            answeredAt: null,
          });
          due.status = 'submitted';
          due.paymentId = payment._id;
          due.updatedAt = reportedAt;
        } else if (fate === 'rejected') {
          // The payment was turned down, so the fee is waiting to be paid again.
          const reportedAt = laterOf(sentAt, new Date(now.getTime() - 30 * HOUR_MS));
          const answeredAt = laterOf(reportedAt, new Date(now.getTime() - 20 * HOUR_MS));
          addPayment({
            due,
            mode: 'upi',
            status: 'rejected',
            paidOn: istDateOf(reportedAt),
            sentAt: reportedAt,
            answeredAt,
            rejectReason:
              'This transaction ID is not in the bank statement. Please check the ID in your UPI app and send it again.',
          });
          due.updatedAt = answeredAt;
        } else if (fate === 'cancelled') {
          const cancelledAt = istMoment(dayIn(month, 6), '12:00');
          due.status = 'cancelled';
          // A cancelled fee steps aside, so the month can be asked for again.
          due.countsForMonth = false;
          due.cancelledAt = cancelledAt;
          due.cancelReason =
            'Away for the whole month with a doctor’s note, so the fee was waived.';
          due.updatedAt = cancelledAt;
        }
        dues.push(due);

        // The reminder in the student's inbox. Old ones were read long ago; this
        // month's is still unread for those who have not paid.
        const unread = offset === 0 && due.status === 'pending' && student.index % 3 !== 1;
        if (student !== leaver) {
          inbox.push({
            _id: newId(),
            notificationId: reminderId,
            userId: student.userId,
            readAt: unread ? null : new Date(sentAt.getTime() + between(1, 30) * HOUR_MS),
            emailStatus: 'none',
            link: `/student/fees/${String(due._id)}`,
            createdAt: sentAt,
            updatedAt: sentAt,
          });
          recipients += 1;
        }
      }

      notifications.push({
        _id: reminderId,
        kind: 'fee_reminder',
        event: null,
        title: label,
        body: `Your fee is due by ${formatIstDate(dueDate)}.`,
        images: [],
        link: null,
        audience: everyStudent,
        sendEmail: false,
        recipientCount: recipients,
        createdBy: adminId,
        createdAt: sentAt,
        updatedAt: sentAt,
      });
    }

    // A fee that is not monthly: an exam fee for class 10, asked for last month.
    const examDueDate = dayIn(monthAt(-1), 20);
    const examSentAt = istMoment(dayIn(monthAt(-1), 12), '10:30');
    const examReminderId = newId();
    const examStudents = students.filter(
      (student) => student.classLevel === '10' && student.startDate <= examDueDate,
    );
    for (const [place, student] of examStudents.entries()) {
      const due: WithId<FeeDue> = {
        _id: newId(),
        studentId: student.studentId,
        userId: student.userId,
        branchId: student.branchId,
        feeType: 'other',
        period: null,
        month: examDueDate.slice(0, 7),
        label: 'Pre-board exam fee',
        amount: EXAM_FEE,
        dueDate: examDueDate,
        message: 'For the pre-board test series and the printed papers.',
        upi,
        reminderId: examReminderId,
        status: 'pending',
        countsForMonth: false,
        paidAt: null,
        paymentId: null,
        lastRemindedAt: examSentAt,
        cancelledAt: null,
        cancelReason: null,
        createdBy: adminId,
        createdAt: examSentAt,
        updatedAt: examSentAt,
      };
      if (place === 2) {
        const cancelledAt = new Date(examSentAt.getTime() + 2 * DAY_MS);
        due.status = 'cancelled';
        due.cancelledAt = cancelledAt;
        due.cancelReason = 'Entered twice by mistake.';
        due.updatedAt = cancelledAt;
      } else if (place % 3 !== 1) {
        settle(due, student, earlierDay(addDays(examDueDate, -between(0, 6)), yesterday));
      }
      dues.push(due);
      inbox.push({
        _id: newId(),
        notificationId: examReminderId,
        userId: student.userId,
        readAt: new Date(examSentAt.getTime() + between(1, 40) * HOUR_MS),
        emailStatus: 'none',
        link: `/student/fees/${String(due._id)}`,
        createdAt: examSentAt,
        updatedAt: examSentAt,
      });
    }
    notifications.push({
      _id: examReminderId,
      kind: 'fee_reminder',
      event: null,
      title: 'Pre-board exam fee',
      body: `${formatInr(EXAM_FEE)} is due by ${formatIstDate(examDueDate)}.\n\nFor the pre-board test series and the printed papers.`,
      images: [],
      link: null,
      audience: {
        type: 'students',
        label: `${examStudents.length} students`,
        ids: examStudents.map((student) => student.studentId),
      },
      sendEmail: false,
      recipientCount: examStudents.length,
      createdBy: adminId,
      createdAt: examSentAt,
      updatedAt: examSentAt,
    });

    // Receipt numbers run in the order the payments were verified, one series a year.
    const receiptSeq = new Map<string, number>();
    const verified = payments
      .filter((payment) => payment.status === 'verified' && payment.verifiedAt)
      .sort(
        (first, second) => (first.verifiedAt?.getTime() ?? 0) - (second.verifiedAt?.getTime() ?? 0),
      );
    for (const payment of verified) {
      const year = istDateOf(payment.verifiedAt ?? now).slice(0, 4);
      const seq = (receiptSeq.get(year) ?? 0) + 1;
      receiptSeq.set(year, seq);
      payment.receiptNo = `SSR-${year}-${String(seq).padStart(4, '0')}`;
    }
    await FeeDueModel.insertMany(dues, { timestamps: false });
    await PaymentModel.insertMany(payments, { timestamps: false });

    // ----- Messages from the teacher -----
    const announce = (input: {
      title: string;
      body: string;
      audience: StoredAudience;
      to: ReadonlyArray<DemoStudent>;
      hoursAgo: number;
      // How many of each ten have read it.
      readOfTen: number;
    }): void => {
      const at = new Date(now.getTime() - input.hoursAgo * HOUR_MS);
      const id = newId();
      notifications.push({
        _id: id,
        kind: 'announcement',
        event: null,
        title: input.title,
        body: input.body,
        images: [],
        link: null,
        audience: input.audience,
        sendEmail: false,
        recipientCount: input.to.length,
        createdBy: adminId,
        createdAt: at,
        updatedAt: at,
      });
      for (const student of input.to) {
        // The first student keeps the newest ones unread, to show the bell's count.
        const read =
          student.index === 0 ? input.readOfTen === 10 : student.index % 10 < input.readOfTen;
        inbox.push({
          _id: newId(),
          notificationId: id,
          userId: student.userId,
          readAt: read ? earlierOf(new Date(at.getTime() + between(1, 12) * HOUR_MS), now) : null,
          emailStatus: 'none',
          link: null,
          createdAt: at,
          updatedAt: at,
        });
      }
    };
    const sector17 = branchOf('Sector 17');
    const mathsTen = courses.find(
      (course) => course.name === buildCourseName('CBSE', '10', 'Mathematics'),
    );
    announce({
      title: 'Unit tests begin on Monday',
      body: 'The monthly unit tests begin on Monday. Each test is 40 minutes, at the start of class. Revise the chapters done this month.',
      audience: everyStudent,
      to: students,
      hoursAgo: 20 * 24,
      readOfTen: 10,
    });
    announce({
      title: 'Parent–teacher meeting on Saturday',
      body: 'Parents of the Sector 17 branch are invited on Saturday between 4 pm and 6 pm. You can also book a time on the Appointments page.',
      audience: {
        type: 'branch',
        label: `${sector17.name}, ${sector17.city}`,
        ids: [sector17._id],
      },
      to: students.filter((student) => student.branchId.equals(sector17._id)),
      hoursAgo: 9 * 24,
      readOfTen: 8,
    });
    if (mathsTen) {
      const enrolled = new Set(
        enrollments
          .filter((enrollment) => enrollment.courseId.equals(mathsTen._id) && enrollment.isActive)
          .map((enrollment) => String(enrollment.studentId)),
      );
      announce({
        title: 'New worksheet for class 10 Mathematics',
        body: 'A practice worksheet is on the Study material page. Bring your answers to the next class.',
        audience: { type: 'course', label: mathsTen.name, ids: [mathsTen._id] },
        to: students.filter((student) => enrolled.has(String(student.studentId))),
        hoursAgo: 3 * 24,
        readOfTen: 5,
      });
    }
    announce({
      title: 'Winter timings from next week',
      body: 'From Monday, evening classes start 30 minutes earlier, at 3:30 pm, and end at 7:30 pm.\n\nThe Saturday test stays at its usual time.',
      audience: everyStudent,
      to: students,
      hoursAgo: 18,
      readOfTen: 2,
    });

    // ----- Appointments -----
    const appointments: Array<WithId<Appointment>> = [];
    const takenSlots = new Set<number>();
    // The first free half-hour at a branch, on its first open day counting from a day.
    const slotAt = (
      branchName: string,
      fromDay: string,
      step: 1 | -1,
    ): { startAt: Date; endAt: Date } => {
      const hours = DEMO_HOURS[branchName] ?? [];
      for (let tries = 0, date = fromDay; tries < 60; tries += 1, date = addDays(date, step)) {
        const open = hours.find((entry) => entry.weekday === weekdayOf(date));
        if (!open) continue;
        const first = istMoment(date, open.start).getTime();
        const last = istMoment(date, open.end).getTime();
        for (let start = first; start + 30 * MINUTE_MS <= last; start += 30 * MINUTE_MS) {
          if (takenSlots.has(start)) continue;
          takenSlots.add(start);
          return { startAt: new Date(start), endAt: new Date(start + 30 * MINUTE_MS) };
        }
      }
      throw new Error(`No free appointment time was found at ${branchName}.`);
    };
    const book = (input: {
      branchName: string;
      fromDay: string;
      step: 1 | -1;
      status: AppointmentStatus;
      visitor: string;
      relation: AppointmentRelation;
      purpose: AppointmentPurpose;
      classOf: readonly [board: string, classLevel: string];
      message?: string;
      student?: DemoStudent;
      cancelledBy?: 'visitor' | 'admin';
      cancelReason?: string;
      adminNote?: string;
    }): WithId<Appointment> => {
      const { startAt, endAt } = slotAt(input.branchName, input.fromDay, input.step);
      const bookedAt = earlierOf(
        new Date(startAt.getTime() - between(2, 6) * DAY_MS),
        new Date(now.getTime() - between(3, 40) * HOUR_MS),
      );
      const place = appointments.length;
      const appointment: WithId<Appointment> = {
        _id: newId(),
        branchId: branchOf(input.branchName)._id,
        hostUserId: adminId,
        startAt,
        endAt,
        visitor: {
          name: input.visitor,
          relation: input.relation,
          phone: String(9000003000 + place),
          email: `${input.visitor.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`,
          board: input.classOf[0],
          classLevel: input.classOf[1],
        },
        purpose: input.purpose,
        message: input.message ?? '',
        studentUserId: input.student?.userId ?? null,
        status: input.status,
        // Only a booking that is still on holds its time.
        isActive: input.status === 'pending' || input.status === 'confirmed',
        manageTokenHashes: [],
        adminNote: input.adminNote ?? '',
        cancelReason: input.cancelReason ?? null,
        cancelledBy: input.cancelledBy ?? null,
        reminderSentAt: null,
        ip: null,
        createdAt: bookedAt,
        updatedAt: bookedAt,
      };
      appointments.push(appointment);
      return appointment;
    };

    // Whichever demo branch takes meetings today gets three bookings for today.
    const todaysBranch = Object.entries(DEMO_HOURS).find(([, hours]) =>
      hours.some((entry) => entry.weekday === weekdayOf(today)),
    )?.[0];
    if (todaysBranch) {
      book({
        branchName: todaysBranch,
        fromDay: today,
        step: 1,
        status: 'confirmed',
        visitor: 'Meenakshi Sood',
        relation: 'parent',
        purpose: 'admission',
        classOf: ['CBSE', '9'],
        message: 'We are moving to the city next month and want to see the branch.',
      });
      book({
        branchName: todaysBranch,
        fromDay: today,
        step: 1,
        status: 'pending',
        visitor: 'Harish Bedi',
        relation: 'parent',
        purpose: 'fees',
        classOf: ['CBSE', '10'],
      });
      book({
        branchName: todaysBranch,
        fromDay: today,
        step: 1,
        status: 'cancelled',
        visitor: 'Ritika Jain',
        relation: 'parent',
        purpose: 'other',
        classOf: ['ICSE', '9'],
        cancelledBy: 'visitor',
        cancelReason: 'Something came up at work. I will book again next week.',
      });
    }
    const featured = students[0];
    if (!featured) throw new Error('No demo students were made.');
    const upcoming: WithId<Appointment>[] = [
      book({
        branchName: featured.branchName,
        fromDay: addDays(today, 2),
        step: 1,
        status: 'confirmed',
        visitor: featured.name,
        relation: 'student',
        purpose: 'progress',
        classOf: [featured.board, featured.classLevel],
        message: 'I want to talk about the pre-board plan for Mathematics.',
        student: featured,
      }),
      book({
        branchName: 'Phase 7',
        fromDay: addDays(today, 1),
        step: 1,
        status: 'pending',
        visitor: 'Amrit Sidhu',
        relation: 'parent',
        purpose: 'admission',
        classOf: ['PSEB', '8'],
        message: 'Is there a seat in class 8 Science from January?',
      }),
      book({
        branchName: 'Sector 11',
        fromDay: addDays(today, 1),
        step: 1,
        status: 'pending',
        visitor: 'Shalini Rana',
        relation: 'parent',
        purpose: 'progress',
        classOf: ['CBSE', '10'],
      }),
      book({
        branchName: 'Mamun',
        fromDay: addDays(today, 1),
        step: 1,
        status: 'confirmed',
        visitor: 'Kuldeep Pathania',
        relation: 'parent',
        purpose: 'admission',
        classOf: ['PSEB', '10'],
      }),
    ];
    const past: ReadonlyArray<[string, number, AppointmentStatus, string, AppointmentPurpose]> = [
      ['Sector 17', 4, 'completed', 'Rekha Thakur', 'admission'],
      ['Sector 35', 9, 'completed', 'Vinod Saini', 'progress'],
      ['Manimajra', 15, 'completed', 'Pallavi Goyal', 'fees'],
      ['Sector 70', 20, 'completed', 'Jaspreet Brar', 'admission'],
      ['Phase 7', 12, 'no_show', 'Mohit Khanna', 'admission'],
      ['Sector 11', 7, 'cancelled', 'Geeta Negi', 'other'],
      ['Mamun', 18, 'cancelled', 'Suresh Dogra', 'progress'],
    ];
    for (const [place, [branchName, daysAgo, status, visitor, purpose]] of past.entries()) {
      book({
        branchName,
        fromDay: addDays(today, -daysAgo),
        step: -1,
        status,
        visitor,
        relation: 'parent',
        purpose,
        classOf: pick(BRANCH_PLANS, place).classes[0] ?? ['CBSE', '10'],
        ...(status === 'cancelled'
          ? place % 2 === 0
            ? {
                cancelledBy: 'admin' as const,
                cancelReason: 'The teacher is away that day. Please pick another time.',
              }
            : { cancelledBy: 'visitor' as const, cancelReason: 'We could not make it.' }
          : {}),
        ...(status === 'completed' ? { adminNote: 'Met the parent. Shared the fee sheet.' } : {}),
      });
    }
    await AppointmentModel.insertMany(appointments, { timestamps: false });

    // ----- Messages from the website -----
    const contactPlans: ReadonlyArray<{
      name: string;
      subject: string;
      message: string;
      status: ContactStatus;
      hoursAgo: number;
      branchName?: string;
      reply?: string;
    }> = [
      {
        name: 'Nidhi Aggarwal',
        subject: 'Do you teach class 11 Commerce?',
        message:
          'My daughter moves to class 11 in April. Do you take Accountancy and Economics at Sector 35?',
        status: 'new',
        hoursAgo: 3,
        branchName: 'Sector 35',
      },
      {
        name: 'Tarun Vohra',
        subject: 'Fee for two children',
        message: 'I have two children, in classes 8 and 10. Is there a concession when both join?',
        status: 'new',
        hoursAgo: 21,
      },
      {
        name: 'Farah Khan',
        subject: 'Timings on Saturday',
        message: 'Are classes held on Saturday at the Mamun branch, and until what time?',
        status: 'new',
        hoursAgo: 40,
        branchName: 'Mamun',
      },
      {
        name: 'Ramesh Chauhan',
        subject: 'Demo class',
        message: 'Can my son sit in one class before we decide? He is in class 9, CBSE.',
        status: 'replied',
        hoursAgo: 4 * 24,
        branchName: 'Manimajra',
        reply:
          'Yes, he is welcome to sit in one class free of charge. Please book a visit on the website so we can tell you the day.',
      },
      {
        name: 'Anu Mathur',
        subject: 'Study material',
        message: 'Do students get printed notes, or is everything online?',
        status: 'replied',
        hoursAgo: 8 * 24,
        reply:
          'Both. Notes and worksheets are in the student portal, and printed worksheets are handed out in class.',
      },
      {
        name: 'Gagan Walia',
        subject: 'Transport',
        message: 'Is there a van from Zirakpur to the Phase 7 branch?',
        status: 'closed',
        hoursAgo: 16 * 24,
        branchName: 'Phase 7',
        reply:
          'We do not run transport ourselves, but two parents from Zirakpur share a ride. Call the branch and we will put you in touch.',
      },
      {
        name: 'Bulk SMS Offers',
        subject: 'Grow your coaching business',
        message: 'We send 1 lakh promotional SMS at the best price. Reply for a quote.',
        status: 'closed',
        hoursAgo: 11 * 24,
      },
    ];
    const contactMessages: Array<WithId<ContactMessage>> = contactPlans.map((plan, place) => {
      const at = new Date(now.getTime() - plan.hoursAgo * HOUR_MS);
      const repliedAt = new Date(at.getTime() + 5 * HOUR_MS);
      return {
        _id: newId(),
        name: plan.name,
        phone: String(9000004000 + place),
        email: `${plan.name.toLowerCase().replace(/[^a-z]+/g, '.')}@example.com`,
        branchId: plan.branchName ? branchOf(plan.branchName)._id : null,
        subject: plan.subject,
        message: plan.message,
        status: plan.status,
        adminNote:
          plan.status === 'closed' && !plan.reply ? 'Advertising. Closed without a reply.' : '',
        replies: plan.reply ? [{ body: plan.reply, sentAt: repliedAt, sentBy: adminId }] : [],
        ip: null,
        userAgent: null,
        createdAt: at,
        updatedAt: plan.reply ? repliedAt : at,
      };
    });
    await ContactMessageModel.insertMany(contactMessages, { timestamps: false });

    // ----- What the teacher's bell shows -----
    const theTeacher: StoredAudience = { type: 'admins', label: 'The teacher', ids: [] };
    const tellTeacher = (input: {
      event: string;
      title: string;
      body: string;
      link: string;
      at: Date;
      read: boolean;
    }): void => {
      const id = newId();
      notifications.push({
        _id: id,
        kind: 'system',
        event: input.event,
        title: input.title,
        body: input.body,
        images: [],
        link: input.link,
        audience: theTeacher,
        sendEmail: false,
        recipientCount: 1,
        createdBy: null,
        createdAt: input.at,
        updatedAt: input.at,
      });
      inbox.push({
        _id: newId(),
        notificationId: id,
        userId: adminId,
        readAt: input.read ? new Date(input.at.getTime() + HOUR_MS) : null,
        emailStatus: 'none',
        link: null,
        createdAt: input.at,
        updatedAt: input.at,
      });
    };
    const studentById = new Map(everyone.map((student) => [String(student.studentId), student]));
    for (const student of waiting) {
      const record = studentDocs.find((doc) => doc._id.equals(student.studentId));
      tellTeacher({
        event: 'registration.received',
        title: 'New registration',
        body: `${student.name} (${student.board}, class ${student.classLevel}) registered for ${student.branchName}.`,
        link: `/admin/students/${String(student.studentId)}`,
        at: record?.createdAt ?? now,
        read: false,
      });
    }
    for (const payment of payments.filter((entry) => entry.status === 'submitted')) {
      const student = studentById.get(String(payment.studentId));
      tellTeacher({
        event: 'payment.submitted',
        title: 'Payment to check',
        body: `${student?.name ?? 'A student'} reports paying ${formatInr(payment.amount)} for "${payment.label}". Transaction ID: ${payment.transactionId ?? ''}.`,
        link: '/admin/fees?tab=verify',
        at: payment.createdAt,
        read: now.getTime() - payment.createdAt.getTime() > 12 * HOUR_MS,
      });
    }
    for (const message of contactMessages.filter((entry) => entry.status === 'new')) {
      tellTeacher({
        event: 'contact.received',
        title: 'New message',
        body: `${message.name} wrote: ${message.subject}`,
        link: '/admin/messages',
        at: message.createdAt,
        read: false,
      });
    }
    for (const appointment of appointments.filter((entry) => entry.status === 'pending')) {
      const branchName = [...branches.values()].find((branch) =>
        branch._id.equals(appointment.branchId),
      )?.name;
      tellTeacher({
        event: 'appointment.requested',
        title: 'New appointment request',
        body: `${appointment.visitor.name} asked to meet on ${formatIstDateTime(appointment.startAt)} at ${branchName ?? 'a branch'}.`,
        link: '/admin/appointments',
        at: appointment.createdAt,
        read: false,
      });
    }
    await NotificationModel.insertMany(notifications, { timestamps: false });
    await InboxModel.insertMany(inbox, { timestamps: false });

    // ----- Rules, settings and the counters -----
    const rulesAt = new Date(now.getTime() - 14 * DAY_MS);
    const rules: Array<WithId<Rule>> = RULES.map((rule, order) => ({
      _id: newId(),
      title: rule.title,
      body: rule.body,
      order,
      isActive: rule.isActive ?? true,
      updatedBy: adminId,
      createdAt: rulesAt,
      updatedAt: rulesAt,
    }));
    await RuleModel.insertMany(rules, { timestamps: false });
    await SettingsModel.updateOne(
      { key: 'main' },
      { $set: { upi, rulesUpdatedAt: rulesAt, attendance: { emailParentOnAbsent: false } } },
      { upsert: true },
    );
    // The next admission and receipt numbers carry on from the demo ones.
    const thisYear = today.slice(0, 4);
    const counters = [
      ...[...admissionSeq].map(([year, seq]) => ({ _id: `admission-${year}`, seq })),
      ...[...receiptSeq].map(([year, seq]) => ({ _id: `receipt-${year}`, seq })),
    ];
    for (const kind of ['admission', 'receipt']) {
      if (!counters.some((counter) => counter._id === `${kind}-${thisYear}`)) {
        counters.push({ _id: `${kind}-${thisYear}`, seq: 0 });
      }
    }
    await CounterModel.insertMany(counters);

    // ----- A little history for "Recent activity" -----
    const lastVerified = verified.slice(-3);
    const activity: AuditLog[] = [
      ...students.slice(-3).map((student, place) => ({
        actorId: adminId,
        action: 'registration.approve',
        entity: 'student',
        entityId: String(student.studentId),
        summary: `Approved the registration of ${student.name} for ${student.branchName}.`,
        at: new Date(now.getTime() - (9 - place) * DAY_MS),
      })),
      {
        actorId: adminId,
        action: 'rule.update',
        entity: 'rule',
        entityId: null,
        summary: 'Changed the rule "Pay the monthly fee by the 10th".',
        at: rulesAt,
      },
      {
        actorId: adminId,
        action: 'fee.remind',
        entity: 'feeDue',
        entityId: null,
        summary: `Sent the fee reminder "${monthlyFeeLabel(thisMonth)}" to ${activeCount} students.`,
        at: istMoment(dayIn(thisMonth, 1), '10:00'),
      },
      ...lastVerified.map((payment) => ({
        actorId: adminId,
        action: payment.mode === 'cash' ? 'payment.cash' : 'payment.verify',
        entity: 'payment',
        entityId: String(payment._id),
        summary:
          payment.mode === 'cash'
            ? `Recorded ${formatInr(payment.amount)} in cash for "${payment.label}". Receipt ${payment.receiptNo ?? ''}.`
            : `Verified ${formatInr(payment.amount)} for "${payment.label}" (transaction ${payment.transactionId ?? ''}). Receipt ${payment.receiptNo ?? ''}.`,
        at: payment.verifiedAt ?? now,
      })),
      {
        actorId: null,
        action: 'seed.demo',
        entity: 'database',
        entityId: null,
        summary: 'The seed script filled the database with demo data.',
        at: now,
      },
    ];
    // The steps above wrote entries of their own (the admin login, the branches). One
    // line for the whole seed reads better in "Recent activity".
    await AuditLogModel.deleteMany({});
    await AuditLogModel.insertMany(activity);

    // ----- What was made, and how to sign in -----
    const count = (status: FeeDueStatus): number =>
      dues.filter((due) => due.status === status).length;
    const overdue = dues.filter((due) => due.status === 'pending' && due.dueDate < today).length;
    const login = (index: number): string => students[index]?.username ?? '';
    console.log(`Deleted ${removed} old records, then added the demo data:`);
    console.log(
      `  ${branches.size} branches, ${courses.length} courses, ${materials.length} study material posts`,
    );
    console.log(
      `  ${activeCount} students with a login, ${waiting.length} registrations waiting, 1 turned down, 1 student who left`,
    );
    console.log(
      `  ${attendance.length} attendance marks from ${formatIstDate(historyStart)} to ${formatIstDate(yesterday)}`,
    );
    console.log(
      `  ${dues.length} fees: ${count('paid')} paid, ${count('submitted')} being checked, ${count('pending')} to pay (${overdue} overdue), ${count('cancelled')} cancelled`,
    );
    console.log(
      `  ${appointments.length} appointments (${upcoming.length} still to come), ${contactMessages.length} contact messages, ${rules.length} rules`,
    );
    console.log('');
    console.log('Demo logins (sign in at http://localhost:5173/sign-in):');
    console.log(`  Teacher   ${admin.username}   the ADMIN_PASSWORD in .env`);
    console.log(
      `  Student   ${login(0)}   ${DEMO_PASSWORD}   a fee to pay, a booked visit, unread news`,
    );
    console.log(`  Student   ${login(1)}   ${DEMO_PASSWORD}   a payment the teacher is checking`);
    console.log(`  Student   ${login(2)}   ${DEMO_PASSWORD}   a payment that was not accepted`);
    console.log(`  Student   ${login(3)}   ${DEMO_PASSWORD}   an overdue fee`);
    console.log(`Every demo student has the password ${DEMO_PASSWORD}.`);
    console.log(`Waiting for approval: ${waiting.map((student) => student.username).join(', ')}.`);
  } finally {
    await disconnectDatabase();
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
