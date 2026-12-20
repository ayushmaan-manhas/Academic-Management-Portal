// The words on the Home page.
//
// PLACEHOLDER marks text that stands in until the academy supplies the real wording.
// Every placeholder is listed in the README ("Placeholder content"), so none goes live
// by mistake. The numbers on the page are not here: they are real, from GET /public/stats.
//
// The hero's own words are in home-hero.ts. This file is downloaded later, with the
// sections below the hero, so keep it out of anything the first page load needs.

// PLACEHOLDER: the boards and subjects in the moving strip. Replace with what is taught.
export const boardsAndSubjects: ReadonlyArray<string> = [
  'CBSE',
  'ICSE',
  'PSEB',
  'Mathematics',
  'Science',
  'Physics',
  'Chemistry',
  'Biology',
  'English',
  'Social Science',
  'Accountancy',
  'Economics',
];

export interface StudentBenefit {
  id: 'attendance' | 'fees' | 'material' | 'notifications';
  title: string;
  text: string;
}

// What a student and their parents get in the portal. These describe the product, so
// they are not placeholders, but the academy may reword them.
export const studentBenefits: ReadonlyArray<StudentBenefit> = [
  {
    id: 'attendance',
    title: 'Attendance, day by day',
    text: 'Every class is marked. Parents see the month at a glance and hear the same day about an absence.',
  },
  {
    id: 'fees',
    title: 'Fees without the guesswork',
    text: 'See what is due and when. Pay by UPI, send the transaction ID, and get a receipt once it is verified.',
  },
  {
    id: 'material',
    title: 'Study material that stays put',
    text: 'Notes, worksheets and past papers for your course, ready to open on any phone.',
  },
  {
    id: 'notifications',
    title: 'News that reaches you',
    text: 'Test dates, holidays and reminders arrive in the portal and by email, for the student and the parent.',
  },
];

export interface HowStep {
  id: 'find' | 'visit' | 'enrol' | 'learn';
  title: string;
  text: string;
}

export const howItWorks: ReadonlyArray<HowStep> = [
  {
    id: 'find',
    title: 'Find',
    text: 'Search around you, or by area, PIN code or city, and pick the branch that suits you.',
  },
  {
    id: 'visit',
    title: 'Book a visit',
    text: 'Choose a time to meet the teacher, see the classroom and ask your questions.',
  },
  {
    id: 'enrol',
    title: 'Enrol',
    text: 'Register online. Once the teacher approves, the student gets a login for the portal.',
  },
  {
    id: 'learn',
    title: 'Learn',
    text: 'Attend classes, follow the material, and keep track of attendance and fees together.',
  },
];

export interface Testimonial {
  id: string;
  quote: string;
  name: string;
  // Who is speaking, e.g. "Parent of a class 9 student".
  role: string;
  // True for made-up examples. The page shows a "Sample" badge on these.
  sample: boolean;
}

// PLACEHOLDER: every testimonial below is a made-up sample. Replace them with real ones
// (with permission) and set `sample: false`.
export const testimonials: ReadonlyArray<Testimonial> = [
  {
    id: 't1',
    quote:
      'I used to find out about a missed class a week later. Now I know the same evening, and my daughter knows that I know.',
    name: 'Sample parent',
    role: 'Parent of a class 9 student',
    sample: true,
  },
  {
    id: 't2',
    quote:
      'The worksheets are all in one place, so I revise on the bus. Before, half of them were lost in my bag.',
    name: 'Sample student',
    role: 'Class 10 student',
    sample: true,
  },
  {
    id: 't3',
    quote:
      'The batch is small enough that the teacher notices when my son is stuck. His maths marks went up within a term.',
    name: 'Sample parent',
    role: 'Parent of a class 7 student',
    sample: true,
  },
  {
    id: 't4',
    quote:
      'Paying the fee takes two minutes, and the receipt arrives without my having to ask for it.',
    name: 'Sample parent',
    role: 'Parent of a class 11 student',
    sample: true,
  },
];

export interface Faq {
  id: string;
  question: string;
  answer: string;
}

// PLACEHOLDER: the answers follow how this website works, but the academy should check
// each one, above all timings, batch sizes and fees, before going live.
export const faqs: ReadonlyArray<Faq> = [
  {
    id: 'find-branch',
    question: 'How do I find the branch nearest to me?',
    answer:
      'Open "Find a center" and choose "Use my location", or type your area or PIN code. You will see every branch within the distance you pick, nearest first, on a map and in a list.',
  },
  {
    id: 'visit',
    question: 'Can we visit before enrolling?',
    answer:
      'Yes. Choose a branch and a free time on the Book a visit page, and the teacher will confirm it by email. You can also call the branch or send a message from the Contact page.',
  },
  {
    id: 'parent-login',
    question: 'Do parents get their own login?',
    answer:
      'Parents use their child’s student login. Emails about attendance, fees and announcements go to the parent’s address as well.',
  },
  {
    id: 'fees',
    question: 'How are fees paid?',
    answer:
      'By UPI. You pay from any UPI app, then enter the transaction ID in the portal. The teacher checks it and the portal shows the fee as paid, with a receipt.',
  },
  {
    id: 'absent',
    question: 'What happens if my child misses a class?',
    answer:
      'Attendance is marked for every class. An absence shows in the portal the same day, and the parent gets an email about it.',
  },
  {
    id: 'app',
    question: 'Is there a mobile app?',
    answer:
      'An app for Android and iPhone is on the way. Until then this website works well on a phone, and the student portal has everything the app will have.',
  },
];
