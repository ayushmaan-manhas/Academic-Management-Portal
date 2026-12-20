// The seven DEMO branches, used by `npm run seed:branches` and by `npm run seed`.
//
// DEMO DATA: the addresses, phone numbers and timings below are made up. Replace or
// delete these branches in the admin portal (Branches) before the site goes live.
import { branchInputSchema, type BranchInput, type WeeklyHours } from '@study-shack/shared';
import { recordAudit } from '../src/modules/audit/audit.service.js';
import { BranchModel } from '../src/modules/branches/branch.model.js';
import { slugify } from '../src/modules/branches/branch.service.js';

interface DemoBranch {
  name: string;
  line1: string;
  area: string;
  city: string;
  state: string;
  pincode: string;
  // Written as named fields. The script puts them in GeoJSON order ([lng, lat]) below.
  lat: number;
  lng: number;
  phone: string;
  description: string;
}

const TIMINGS = 'Monday to Saturday, 3 pm to 8 pm';

// DEMO appointment hours, by branch name. One teacher takes every meeting, so no two
// branches share a time: each has its own day or half-day. Weekday 0 is Sunday.
const afternoon = (weekday: number): WeeklyHours => ({ weekday, start: '16:00', end: '19:00' });
const morning = (weekday: number): WeeklyHours => ({ weekday, start: '10:00', end: '13:00' });
export const DEMO_HOURS: Readonly<Record<string, ReadonlyArray<WeeklyHours>>> = {
  'Sector 17': [afternoon(1), afternoon(4)],
  'Sector 35': [afternoon(2)],
  Manimajra: [afternoon(3)],
  'Phase 7': [afternoon(5)],
  'Sector 70': [morning(6)],
  'Sector 11': [afternoon(6)],
  Mamun: [morning(0)],
};

const DEMO_BRANCHES: ReadonlyArray<DemoBranch> = [
  {
    name: 'Sector 17',
    line1: 'SCO 101, first floor',
    area: 'Sector 17-C',
    city: 'Chandigarh',
    state: 'Chandigarh',
    pincode: '160017',
    lat: 30.7412,
    lng: 76.7824,
    phone: '9000000011',
    description:
      'Demo branch. Our city-centre branch, a short walk from the Sector 17 plaza and bus stand.',
  },
  {
    name: 'Sector 35',
    line1: 'SCO 212, second floor',
    area: 'Sector 35-C',
    city: 'Chandigarh',
    state: 'Chandigarh',
    pincode: '160022',
    lat: 30.7225,
    lng: 76.7603,
    phone: '9000000012',
    description: 'Demo branch. Bright classrooms above the Sector 35 market, with parking behind.',
  },
  {
    name: 'Manimajra',
    line1: 'Booth 14, Housing Board Chowk',
    area: 'Manimajra',
    city: 'Chandigarh',
    state: 'Chandigarh',
    pincode: '160101',
    lat: 30.7127,
    lng: 76.8376,
    phone: '9000000013',
    description: 'Demo branch. Serves Manimajra, the IT Park side and Sector 26.',
  },
  {
    name: 'Phase 7',
    line1: 'SCF 45, first floor',
    area: 'Phase 7',
    city: 'Mohali',
    state: 'Punjab',
    pincode: '160061',
    lat: 30.709,
    lng: 76.717,
    phone: '9000000014',
    description: 'Demo branch. In the Phase 7 market, close to the schools of Phases 3B2 to 9.',
  },
  {
    name: 'Sector 70',
    line1: 'SCO 8, second floor',
    area: 'Sector 70',
    city: 'Mohali',
    state: 'Punjab',
    pincode: '160071',
    lat: 30.6985,
    lng: 76.712,
    phone: '9000000015',
    description: 'Demo branch. A quiet branch for Sectors 68 to 71 and Mataur.',
  },
  {
    name: 'Sector 11',
    line1: 'SCO 30, first floor',
    area: 'Sector 11',
    city: 'Panchkula',
    state: 'Haryana',
    pincode: '134109',
    lat: 30.6862,
    lng: 76.853,
    phone: '9000000016',
    description: 'Demo branch. Our Panchkula branch, near the Sector 11 market.',
  },
  // About 200 km north of the others, so the center finder also has a second region
  // to show: "near me" in Chandigarh must not list it, and the map must zoom out for it.
  {
    name: 'Mamun',
    line1: 'Shop 12, Main Bazaar',
    area: 'Mamun',
    city: 'Pathankot',
    state: 'Punjab',
    pincode: '145001',
    // An approximate point in Mamun. Drag the pin in the admin portal to the real spot.
    lat: 32.289,
    lng: 75.703,
    phone: '9000000017',
    description: 'Demo branch. Our Pathankot branch, in Mamun on the Dalhousie road.',
  },
];

function toInput(demo: DemoBranch): BranchInput {
  // The same checks the admin form goes through, so a typo here fails loudly.
  return branchInputSchema.parse({
    name: demo.name,
    description: demo.description,
    headTeacherName: '',
    timingsText: TIMINGS,
    address: {
      line1: demo.line1,
      area: demo.area,
      city: demo.city,
      state: demo.state,
      pincode: demo.pincode,
    },
    location: { lat: demo.lat, lng: demo.lng },
    phone: demo.phone,
    whatsapp: demo.phone,
    email: '',
    isActive: true,
  });
}

export interface DemoBranchResult {
  added: number;
  withHours: number;
  total: number;
}

// Adds the demo branches that are not there yet (matched by web address), and gives
// them made-up appointment hours while no branch has any hours. The database must be
// connected already.
export async function addDemoBranches(): Promise<DemoBranchResult> {
  await BranchModel.init();

  let added = 0;
  for (const demo of DEMO_BRANCHES) {
    const input = toInput(demo);
    const slug = `${slugify(input.name)}-${slugify(input.address.city)}`;
    if (await BranchModel.exists({ slug })) continue;

    await BranchModel.create({
      name: input.name,
      slug,
      description: input.description,
      headTeacherName: input.headTeacherName,
      timingsText: input.timingsText,
      address: input.address,
      cityKey: input.address.city.toLowerCase(),
      location: { type: 'Point', coordinates: [input.location.lng, input.location.lat] },
      phone: input.phone,
      whatsapp: input.whatsapp ?? null,
      email: input.email ?? null,
      isActive: true,
    });
    added += 1;
  }

  if (added > 0) {
    await recordAudit({
      actorId: null,
      action: 'branch.demo_seeded',
      entity: 'branch',
      summary: `The seed script added ${added} demo ${added === 1 ? 'branch' : 'branches'}.`,
    });
  }

  // Hours are given only while no branch has any, so hours set in the admin portal
  // are never touched.
  let withHours = 0;
  const hoursExist = await BranchModel.exists({ 'appointmentHours.weekly.0': { $exists: true } });
  if (!hoursExist) {
    for (const demo of DEMO_BRANCHES) {
      const weekly = DEMO_HOURS[demo.name];
      if (!weekly) continue;
      const slug = `${slugify(demo.name)}-${slugify(demo.city)}`;
      const result = await BranchModel.updateOne(
        { slug },
        { $set: { appointmentHours: { weekly, blockedDates: [] } } },
      );
      withHours += result.modifiedCount;
    }
    if (withHours > 0) {
      await recordAudit({
        actorId: null,
        action: 'branch.demo_hours_seeded',
        entity: 'branch',
        summary: `The seed script gave ${withHours} demo ${withHours === 1 ? 'branch' : 'branches'} appointment hours.`,
      });
    }
  }

  return { added, withHours, total: await BranchModel.countDocuments() };
}
