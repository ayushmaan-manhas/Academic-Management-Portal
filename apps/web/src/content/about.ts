// The words on the About us page.
//
// PLACEHOLDER marks text that stands in until the academy supplies the real wording.
// Nearly everything here is a placeholder: the story, the teacher's profile and the
// achievements are all invented examples. Every placeholder is listed in the README
// ("Placeholder content"). The page shows a "Sample" badge on the invented parts.

// The page's heading is in content/about-intro.ts, which comes with the first download.

export interface StoryMoment {
  id: string;
  // PLACEHOLDER years. Replace with the academy's real dates.
  year: string;
  title: string;
  text: string;
}

// PLACEHOLDER: an invented history. Replace every entry with the academy's own.
export const story: ReadonlyArray<StoryMoment> = [
  {
    id: 'start',
    year: 'Year 1',
    title: 'One room, eight students',
    text: 'Classes begin in a single rented room, with one batch each for maths and science.',
  },
  {
    id: 'word',
    year: 'Year 2',
    title: 'Word gets around',
    text: 'Parents tell other parents. The batches fill up, and a waiting list starts.',
  },
  {
    id: 'second',
    year: 'Year 4',
    title: 'A second branch',
    text: 'A second branch opens across town, so students no longer travel an hour each way.',
  },
  {
    id: 'boards',
    year: 'Year 6',
    title: 'Senior classes',
    text: 'Classes 11 and 12 are added, with commerce alongside the science stream.',
  },
  {
    id: 'cities',
    year: 'Year 8',
    title: 'Three cities',
    text: 'Branches open in neighbouring cities, each run to the same timetable and standards.',
  },
  {
    id: 'online',
    year: 'Today',
    title: 'Everything in one place',
    text: 'Attendance, study material and fees move online, so parents can follow along from home.',
  },
];

// PLACEHOLDER: the teacher's profile. The name, qualifications and message are invented.
export const teacher = {
  name: 'Teacher’s name',
  role: 'Founder and head teacher',
  // Put the photo in apps/web/public and set its path here, e.g. '/teacher.webp'.
  photo: null as string | null,
  qualifications: [
    'M.Sc. Mathematics (placeholder)',
    'B.Ed. (placeholder)',
    'Years of teaching classes 6 to 12 (placeholder)',
  ],
  message:
    'I started teaching because I remember what it felt like to be lost in a class of sixty. Here nobody is lost. I know where each student stands, and so do their parents.',
} as const;

export interface Value {
  id: 'batches' | 'basics' | 'practice' | 'parents' | 'honesty';
  title: string;
  text: string;
}

// PLACEHOLDER: the teaching approach. Reword to match how the academy really works.
export const values: ReadonlyArray<Value> = [
  {
    id: 'batches',
    title: 'Small batches',
    text: 'Few enough students that the teacher can look at every notebook, every class.',
  },
  {
    id: 'basics',
    title: 'Basics before speed',
    text: 'A chapter is finished when it is understood, not when the calendar says so.',
  },
  {
    id: 'practice',
    title: 'Practice, then more practice',
    text: 'Worksheets every week and a test at the end of each unit, with the mistakes gone through together.',
  },
  {
    id: 'parents',
    title: 'Parents in the loop',
    text: 'Attendance, test dates and fees are there for parents to see, without having to ask.',
  },
  {
    id: 'honesty',
    title: 'Plain feedback',
    text: 'We say where a student stands, kindly and clearly, and what will help next.',
  },
];

export interface Achievement {
  id: string;
  figure: string;
  text: string;
}

// PLACEHOLDER: invented achievements, shown with a "Sample" badge. Replace them with
// real, checkable results, or empty the list to hide the block.
export const achievements: ReadonlyArray<Achievement> = [
  { id: 'a1', figure: '9 in 10', text: 'students improved their maths marks within two terms' },
  { id: 'a2', figure: '95%', text: 'average attendance across all batches last year' },
  { id: 'a3', figure: '40+', text: 'students scored above 90% in their board exams' },
];
