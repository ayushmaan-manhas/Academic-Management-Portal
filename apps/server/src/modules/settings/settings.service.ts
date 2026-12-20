import {
  DEFAULT_APPOINTMENT_SETTINGS,
  type AcademySettings,
  type AcademySettingsInput,
  type AppointmentSettings,
} from '@study-shack/shared';
import { withTransaction } from '../../lib/with-transaction.js';
import { recordAudit } from '../audit/audit.service.js';
import type { Actor } from '../branches/branch.service.js';
import { SettingsModel, type Settings } from './settings.model.js';

function toAcademySettings(settings: Settings): AcademySettings {
  return {
    academyName: settings.academyName,
    contact: {
      phone: settings.contact.phone ?? null,
      email: settings.contact.email ?? null,
      address: settings.contact.address,
    },
    // A document saved before these settings existed gets the defaults.
    appointments: { ...DEFAULT_APPOINTMENT_SETTINGS, ...settings.appointments },
  };
}

// The rules the slot generator works to.
export async function getAppointmentRules(): Promise<AppointmentSettings> {
  return (await getAcademySettings()).appointments;
}

// Reads the settings, creating the document with its defaults the first time.
// An "upsert" is an update that inserts the document if it is not there yet. Doing both
// in one step means two requests arriving together cannot create two documents.
export async function getAcademySettings(): Promise<AcademySettings> {
  const settings = await SettingsModel.findOneAndUpdate(
    { key: 'main' },
    { $setOnInsert: { key: 'main' } },
    { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
  ).lean();
  return toAcademySettings(settings);
}

export async function updateAcademySettings(
  input: AcademySettingsInput,
  actor: Actor,
): Promise<AcademySettings> {
  // Make sure the document exists before the transaction changes it.
  await getAcademySettings();
  const settings = await withTransaction(async (session) => {
    const updated = await SettingsModel.findOneAndUpdate(
      { key: 'main' },
      {
        $set: {
          academyName: input.academyName,
          contact: {
            phone: input.contact.phone ?? null,
            email: input.contact.email ?? null,
            address: input.contact.address,
          },
          ...(input.appointments ? { appointments: input.appointments } : {}),
        },
      },
      { returnDocument: 'after', session },
    ).lean();
    if (!updated) throw new Error('The settings document is missing.');
    await recordAudit(
      {
        actorId: actor.id,
        action: 'settings.updated',
        entity: 'settings',
        entityId: 'main',
        summary: input.appointments
          ? "Changed the academy's details or the booking rules."
          : "Changed the academy's name or contact details.",
        ip: actor.ip,
      },
      session,
    );
    return updated;
  });
  return toAcademySettings(settings);
}
