import { DEFAULT_ATTENDANCE_SETTINGS, type AttendanceSettings } from '@study-shack/shared';
import { withTransaction } from '../../lib/with-transaction.js';
import { recordAudit } from '../audit/audit.service.js';
import type { Actor } from '../branches/branch.service.js';
import { SettingsModel, type Settings } from './settings.model.js';
import { getAcademySettings } from './settings.service.js';

// The attendance switches in Settings. Today there is one: whether a family gets an
// email when their child is marked absent.

const toView = (settings: Pick<Settings, 'attendance'> | null): AttendanceSettings => ({
  ...DEFAULT_ATTENDANCE_SETTINGS,
  ...(typeof settings?.attendance?.emailParentOnAbsent === 'boolean'
    ? { emailParentOnAbsent: settings.attendance.emailParentOnAbsent }
    : {}),
});

export async function getAttendanceSettings(): Promise<AttendanceSettings> {
  return toView(await SettingsModel.findOne({ key: 'main' }, { attendance: 1 }).lean());
}

export async function updateAttendanceSettings(
  input: AttendanceSettings,
  actor: Actor,
): Promise<AttendanceSettings> {
  // Make sure the document exists before the transaction changes it.
  await getAcademySettings();
  const settings = await withTransaction(async (session) => {
    const updated = await SettingsModel.findOneAndUpdate(
      { key: 'main' },
      { $set: { 'attendance.emailParentOnAbsent': input.emailParentOnAbsent } },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) throw new Error('The settings document is missing.');
    await recordAudit(
      {
        actorId: actor.id,
        action: 'settings.attendance_updated',
        entity: 'settings',
        entityId: 'main',
        summary: input.emailParentOnAbsent
          ? 'Turned on the email to families when a student is marked absent.'
          : 'Turned off the email to families when a student is marked absent.',
        ip: actor.ip,
      },
      session,
    );
    return updated;
  });
  return toView(settings);
}
