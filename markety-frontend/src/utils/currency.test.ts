import { formatCurrencyEGP } from './currency';

// Intl.NumberFormat inserts a non-breaking space (U+00A0) between the
// currency code and the amount, not a regular space, so build it explicitly
// rather than relying on an invisible character in the source file.
const NBSP = String.fromCharCode(0xa0);

describe('formatCurrencyEGP', () => {
  it('formats a positive number as EGP currency with two decimal places', () => {
    expect(formatCurrencyEGP(1234.5)).toBe(`EGP${NBSP}1,234.50`);
  });

  it('formats zero correctly', () => {
    expect(formatCurrencyEGP(0)).toBe(`EGP${NBSP}0.00`);
  });

  it('formats negative numbers correctly', () => {
    expect(formatCurrencyEGP(-99.9)).toBe(`-EGP${NBSP}99.90`);
  });

  it('rounds to two decimal places', () => {
    expect(formatCurrencyEGP(10.005)).toBe(`EGP${NBSP}10.01`);
  });
});
