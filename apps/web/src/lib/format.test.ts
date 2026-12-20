import { describe, expect, it } from 'vitest';
import { cn } from './cn.ts';
import { formatFileSize, formatInr, formatInrWhole, formatRupees, parseRupees } from './format.ts';

describe('money is rupees, grouped the Indian way', () => {
  it('turns paise into rupees with lakh grouping', () => {
    expect(formatInr(150000)).toBe('₹1,500.00');
    // 12,34,567.50 and not 1,234,567.50.
    expect(formatInr(123456750)).toBe('₹12,34,567.50');
    expect(formatInr(0)).toBe('₹0.00');
  });

  it('drops the paise for headline figures', () => {
    expect(formatInrWhole(250000)).toBe('₹2,500');
    expect(formatInrWhole(123456750)).toBe('₹12,34,568');
  });
});

describe('an amount typed into a field', () => {
  it('shows paise as rupees without the sign, and the paise only when there are some', () => {
    expect(formatRupees(150000)).toBe('1,500');
    expect(formatRupees(150050)).toBe('1,500.50');
    expect(formatRupees(1500000000)).toBe('1,50,00,000');
    expect(formatRupees(0)).toBe('0');
  });

  it('reads rupees however they were typed, and gives paise', () => {
    expect(parseRupees('1500')).toBe(150000);
    expect(parseRupees(' ₹1,500.5 ')).toBe(150050);
    expect(parseRupees('0')).toBe(0);
    // Decimal arithmetic must not lose a paisa: 1500.1 × 100 is 150009.99… in a computer.
    expect(parseRupees('1500.10')).toBe(150010);
    expect(parseRupees('1,00,000')).toBe(10000000);
  });

  it('gives null for anything that is not an amount', () => {
    for (const text of ['', 'fifteen', '-5', '1500.123', '1.5.0', '15e3', '1500.']) {
      expect(parseRupees(text)).toBeNull();
    }
  });

  it('reads back what it wrote', () => {
    for (const paise of [0, 5, 150000, 150050, 9999999]) {
      expect(parseRupees(formatRupees(paise))).toBe(paise);
    }
  });
});

describe('formatFileSize', () => {
  it('uses KB below one megabyte and MB from there', () => {
    expect(formatFileSize(348160)).toBe('340 KB');
    expect(formatFileSize(200)).toBe('1 KB');
    expect(formatFileSize(1024 * 1024)).toBe('1 MB');
    expect(formatFileSize(2.5 * 1024 * 1024)).toBe('2.5 MB');
  });
});

describe('cn', () => {
  it('skips falsy parts', () => {
    expect(cn('a', false, null, undefined, 'b')).toBe('a b');
  });

  it('lets a later class override an earlier one', () => {
    expect(cn('rounded-lg p-4', 'rounded-full')).toBe('p-4 rounded-full');
    expect(cn('flex items-center', 'block')).toBe('items-center block');
  });

  it('knows the custom tokens from theme.css', () => {
    // text-display is a size and text-ink is a colour, so both stay.
    expect(cn('text-sm text-ink', 'text-display')).toBe('text-ink text-display');
    expect(cn('rounded-control', 'rounded-full')).toBe('rounded-full');
    expect(cn('shadow-soft', 'shadow-glow')).toBe('shadow-glow');
  });
});
