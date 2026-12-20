// The words in the Home page's hero. They are part of the site's first download, so
// this file stays small: everything else on Home is in home.ts, which loads later.
//
// PLACEHOLDER marks text that stands in until the academy supplies the real wording.
// The line above the headline is the tagline in site.ts.

export const hero = {
  // PLACEHOLDER: the headline. Keep it to two short lines.
  headline: ['Small batches.', 'Big steps forward.'],
  // PLACEHOLDER: one or two sentences under the headline.
  lead: 'Tuition classes near your home, with a teacher who knows every student. Parents see attendance, study material and fees in one place.',
} as const;
