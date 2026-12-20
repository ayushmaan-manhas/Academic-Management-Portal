import { Types, type QueryFilter } from 'mongoose';
import type { Audience } from '@study-shack/shared';
import { AppError } from '../../lib/app-error.js';
import { exactPattern } from '../../lib/search.js';
import { BranchModel } from '../branches/branch.model.js';
import { CourseModel } from '../courses/course.model.js';
import { EnrollmentModel } from '../students/enrollment.model.js';
import { StudentModel, type Student } from '../students/student.model.js';
import { familyEmails } from '../students/student.views.js';
import { UserModel } from '../users/user.model.js';
import type { StoredAudience } from './notification.model.js';

// One person a message goes to.
export interface Recipient {
  userId: Types.ObjectId;
  studentId: Types.ObjectId;
  name: string;
  // The student's own address and the parent's, whichever exist.
  emails: string[];
}

export interface ResolvedAudience {
  recipients: Recipient[];
  // The audience as it is saved with the message.
  stored: StoredAudience;
}

const invalidAudience = (field: string, message: string): AppError =>
  new AppError(400, 'VALIDATION_ERROR', 'Some fields are invalid.', { [field]: [message] });

const toIds = (ids: string[]): Types.ObjectId[] => ids.map((id) => new Types.ObjectId(id));

// Turns "who" into a filter on student records, and a label in words.
async function describe(
  audience: Audience,
): Promise<{ filter: QueryFilter<Student>; stored: StoredAudience }> {
  switch (audience.type) {
    case 'student': {
      const id = new Types.ObjectId(audience.studentId);
      const student = await StudentModel.findById(id, { userId: 1 }).lean();
      const user = student ? await UserModel.findById(student.userId, { name: 1 }).lean() : null;
      if (!student || !user) {
        throw invalidAudience('audience.studentId', 'This student was not found.');
      }
      return {
        filter: { _id: id },
        stored: { type: 'student', label: user.name, ids: [id] },
      };
    }
    case 'students': {
      const ids = toIds(audience.studentIds);
      return {
        filter: { _id: { $in: ids } },
        // The label is finished in resolveAudience, once the number is known.
        stored: { type: 'students', label: '', ids },
      };
    }
    case 'branch': {
      const branch = await BranchModel.findById(audience.branchId, { name: 1, address: 1 }).lean();
      if (!branch) throw invalidAudience('audience.branchId', 'Choose a branch from the list.');
      return {
        filter: { branchId: branch._id },
        stored: {
          type: 'branch',
          label: `${branch.name}, ${branch.address.city}`,
          ids: [branch._id],
        },
      };
    }
    case 'course': {
      const course = await CourseModel.findById(audience.courseId, { name: 1 }).lean();
      if (!course) throw invalidAudience('audience.courseId', 'Choose a course from the list.');
      // Only enrollments that are running now. A student who left the course is not in it.
      const studentIds = await EnrollmentModel.distinct('studentId', {
        courseId: course._id,
        isActive: true,
      });
      return {
        filter: { _id: { $in: studentIds } },
        stored: { type: 'course', label: course.name, ids: [course._id] },
      };
    }
    case 'class':
      return {
        // "cbse" and "CBSE" are the same board.
        filter: { board: exactPattern(audience.board), classLevel: audience.classLevel },
        stored: {
          type: 'class',
          label: `${audience.board}, class ${audience.classLevel}`,
          ids: [],
          board: audience.board,
          classLevel: audience.classLevel,
        },
      };
    case 'all':
      return { filter: {}, stored: { type: 'all', label: 'Everyone', ids: [] } };
  }
}

// The people an audience holds right now. Only active students count: a registration
// that is still waiting, a rejected one and a disabled account get nothing.
export async function resolveAudience(audience: Audience): Promise<ResolvedAudience> {
  const { filter, stored } = await describe(audience);
  const students = await StudentModel.find(filter, { userId: 1, parent: 1 }).lean();
  const users = await UserModel.find(
    { _id: { $in: students.map((student) => student.userId) }, role: 'student', status: 'active' },
    { name: 1, email: 1 },
  ).lean();
  const userById = new Map(users.map((user) => [String(user._id), user]));

  const recipients: Recipient[] = [];
  for (const student of students) {
    const user = userById.get(String(student.userId));
    if (!user) continue;
    recipients.push({
      userId: user._id,
      studentId: student._id,
      name: user.name,
      emails: familyEmails(user, student),
    });
  }

  if (stored.type === 'students') {
    stored.label = recipients.length === 1 ? '1 student' : `${recipients.length} students`;
    // Keep only the ones the message really goes to.
    stored.ids = recipients.map((recipient) => recipient.studentId);
  }
  return { recipients, stored };
}
