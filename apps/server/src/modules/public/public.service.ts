import type { PublicStats } from '@study-shack/shared';
import { BranchModel } from '../branches/branch.model.js';
import { CourseModel } from '../courses/course.model.js';
import { UserModel } from '../users/user.model.js';

// The numbers on Home and About. Counting is cheap, but these pages are the busiest,
// so the answer is remembered for 10 minutes instead of being counted on every visit.
const STATS_TTL_MS = 10 * 60 * 1000;
let cached: { stats: PublicStats; until: number } | null = null;

// Called when a branch or a course changes, so the public pages do not show stale numbers.
export function resetStatsCache(): void {
  cached = null;
}

export async function getPublicStats(now: number = Date.now()): Promise<PublicStats> {
  if (cached && cached.until > now) return cached.stats;

  const activeBranches = await BranchModel.find({ isActive: true }, { _id: 1 }).lean();
  const activeBranchIds = activeBranches.map((branch) => branch._id);
  const [cities, students, courses] = await Promise.all([
    BranchModel.distinct('cityKey', { isActive: true }),
    UserModel.countDocuments({ role: 'student', status: 'active' }),
    // The same courses the explorer shows: active, and taught at a branch on the website.
    CourseModel.countDocuments({ status: 'active', branchIds: { $in: activeBranchIds } }),
  ]);
  const stats: PublicStats = {
    branches: activeBranchIds.length,
    cities: cities.length,
    students,
    courses,
  };
  cached = { stats, until: now + STATS_TTL_MS };
  return stats;
}
