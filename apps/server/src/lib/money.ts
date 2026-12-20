// Money is stored as whole paise: 150000 is ₹1,500.00. Whole numbers add up exactly;
// decimals such as 0.1 + 0.2 do not.

const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const inrWhole = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

// 150000 becomes "₹1,500", and 150050 becomes "₹1,500.50". For emails and the audit log.
export function formatInr(paise: number): string {
  return paise % 100 === 0 ? inrWhole.format(paise / 100) : inr.format(paise / 100);
}

// Always with the paise: 150000 becomes "₹1,500.00". For receipts and statements, where
// a column of amounts must line up.
export function formatInrExact(paise: number): string {
  return inr.format(paise / 100);
}

const ONES = [
  'Zero',
  'One',
  'Two',
  'Three',
  'Four',
  'Five',
  'Six',
  'Seven',
  'Eight',
  'Nine',
  'Ten',
  'Eleven',
  'Twelve',
  'Thirteen',
  'Fourteen',
  'Fifteen',
  'Sixteen',
  'Seventeen',
  'Eighteen',
  'Nineteen',
];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

// 0 to 99.
function belowHundred(value: number): string {
  if (value < 20) return ONES[value] ?? '';
  const tens = TENS[Math.floor(value / 10)] ?? '';
  const ones = value % 10;
  return ones === 0 ? tens : `${tens} ${ONES[ones] ?? ''}`;
}

// 0 to 999.
function belowThousand(value: number): string {
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const parts: string[] = [];
  if (hundreds > 0) parts.push(`${ONES[hundreds] ?? ''} Hundred`);
  if (rest > 0 || hundreds === 0) parts.push(belowHundred(rest));
  return parts.join(' ');
}

// A whole number in words, the Indian way: thousands, then lakhs (1,00,000), then
// crores (1,00,00,000). 1234567 is "Twelve Lakh Thirty Four Thousand Five Hundred
// Sixty Seven".
export function numberInWords(value: number): string {
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`Cannot write ${value} in words: it must be a whole number, 0 or more.`);
  }
  if (value === 0) return ONES[0] ?? 'Zero';
  const crores = Math.floor(value / 1_00_00_000);
  const lakhs = Math.floor((value % 1_00_00_000) / 1_00_000);
  const thousands = Math.floor((value % 1_00_000) / 1000);
  const rest = value % 1000;
  const parts: string[] = [];
  // More than 99 crore is written with the same words again: "One Hundred Crore".
  if (crores > 0) parts.push(`${numberInWords(crores)} Crore`);
  if (lakhs > 0) parts.push(`${belowHundred(lakhs)} Lakh`);
  if (thousands > 0) parts.push(`${belowHundred(thousands)} Thousand`);
  if (rest > 0) parts.push(belowThousand(rest));
  return parts.join(' ');
}

// An amount as a receipt writes it: 150050 paise is
// "Rupees One Thousand Five Hundred and Fifty Paise Only".
export function rupeesInWords(paise: number): string {
  if (!Number.isInteger(paise) || paise < 0) {
    throw new Error(`Cannot write ${paise} paise in words.`);
  }
  const rupees = Math.floor(paise / 100);
  const rest = paise % 100;
  const rupeePart = `Rupees ${numberInWords(rupees)}`;
  return rest === 0 ? `${rupeePart} Only` : `${rupeePart} and ${belowHundred(rest)} Paise Only`;
}
