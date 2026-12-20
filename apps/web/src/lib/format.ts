// Money is stored as integer paise: 150000 is ₹1,500.00.
const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const inrWhole = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

// 150000 becomes "₹1,500.00".
export function formatInr(paise: number): string {
  return inr.format(paise / 100);
}

// 150000 becomes "₹1,500". For headline figures where paise would be noise.
export function formatInrWhole(paise: number): string {
  return inrWhole.format(Math.round(paise / 100));
}

const inrShort = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  notation: 'compact',
  maximumFractionDigits: 1,
});

// 12000000 becomes "₹1.2L" and 1500000 becomes "₹15K": short enough for a chart's scale.
// India counts in lakh (L, one hundred thousand) and crore (Cr, ten million).
export function formatInrShort(paise: number): string {
  return inrShort.format(paise / 100);
}

const whole = new Intl.NumberFormat('en-IN');
const twoDecimals = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

// An amount as it is typed into a field, without the ₹ sign: 150000 becomes "1,500",
// and 150050 becomes "1,500.50".
export function formatRupees(paise: number): string {
  return paise % 100 === 0 ? whole.format(paise / 100) : twoDecimals.format(paise / 100);
}

// Reads an amount someone typed, in rupees, and gives it back in paise:
// "1,500" is 150000 and "1500.5" is 150050. Anything that is not an amount gives null.
export function parseRupees(text: string): number | null {
  const tidy = text.replace(/[₹,\s]/g, '');
  if (!/^\d{1,9}(\.\d{1,2})?$/.test(tidy)) return null;
  // Rounding undoes the tiny error of decimal arithmetic (1500.1 * 100 is 150009.99…).
  return Math.round(Number(tidy) * 100);
}
const oneDecimal = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 });

// 1234567 becomes "12,34,567" (Indian grouping).
export function formatNumber(value: number): string {
  return whole.format(value);
}

// A percentage with at most one decimal: 92.5 becomes "92.5%" and 80 becomes "80%".
// Null means there is nothing to work a percentage out from, and shows as a dash.
export function formatPercent(percent: number | null): string {
  return percent === null ? '–' : `${oneDecimal.format(percent)}%`;
}

// A distance for "near me": 0.4 becomes "400 m", 2.44 becomes "2.4 km".
export function formatDistance(km: number): string {
  if (km < 1) return `${whole.format(Math.max(50, Math.round(km * 20) * 50))} m`;
  return `${oneDecimal.format(km)} km`;
}

// The size of a file: 348160 becomes "340 KB", 2621440 becomes "2.5 MB".
export function formatFileSize(bytes: number): string {
  const megabytes = bytes / (1024 * 1024);
  if (megabytes >= 1) return `${oneDecimal.format(megabytes)} MB`;
  return `${whole.format(Math.max(1, Math.round(bytes / 1024)))} KB`;
}

// Phone numbers are stored as digits only (see phoneSchema in packages/shared).
// "9876543210" becomes "98765 43210". A landline keeps its STD code: "0172 2700000".
export function formatPhone(digits: string): string {
  if (/^[6-9]\d{9}$/.test(digits)) return `${digits.slice(0, 5)} ${digits.slice(5)}`;
  if (/^0\d{9,10}$/.test(digits)) return `${digits.slice(0, 4)} ${digits.slice(4)}`;
  return digits;
}

// The address for a tap-to-call link.
export function telHref(digits: string): string {
  return /^[6-9]\d{9}$/.test(digits) ? `tel:+91${digits}` : `tel:${digits}`;
}

// Opens a WhatsApp chat with a mobile number. wa.me needs the country code and no "+".
export function whatsappHref(digits: string): string {
  return `https://wa.me/91${digits}`;
}
