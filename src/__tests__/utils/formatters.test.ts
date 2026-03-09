import { formatDate, getTodayString, formatCalories, formatMacro } from '../../utils/formatters';

describe('formatDate', () => {
  it('formats a date to YYYY-MM-DD string', () => {
    const date = new Date('2025-03-15T12:00:00Z');
    expect(formatDate(date)).toBe('2025-03-15');
  });

  it('pads single-digit month and day', () => {
    const date = new Date('2025-01-05T00:00:00Z');
    expect(formatDate(date)).toBe('2025-01-05');
  });

  it('handles end of year dates', () => {
    const date = new Date('2025-12-31T23:59:59Z');
    expect(formatDate(date)).toBe('2025-12-31');
  });

  it('handles start of year dates', () => {
    const date = new Date('2025-01-01T00:00:00Z');
    expect(formatDate(date)).toBe('2025-01-01');
  });

  it('handles leap year dates', () => {
    const date = new Date('2024-02-29T12:00:00Z');
    expect(formatDate(date)).toBe('2024-02-29');
  });
});

describe('getTodayString', () => {
  it('returns a string in YYYY-MM-DD format', () => {
    const result = getTodayString();
    expect(result).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('matches formatDate called with new Date()', () => {
    // Freeze time to prevent race conditions
    const now = new Date();
    const expected = formatDate(now);
    const result = getTodayString();
    // They should be the same date (could differ by a ms at midnight)
    expect(result).toBe(expected);
  });
});

describe('formatCalories', () => {
  it('formats small values without commas', () => {
    expect(formatCalories(500)).toBe('500');
  });

  it('rounds decimal values', () => {
    expect(formatCalories(499.7)).toBe('500');
    expect(formatCalories(499.2)).toBe('499');
  });

  it('formats thousands with locale separators', () => {
    const result = formatCalories(2500);
    // Locale-dependent, but should contain the digits "2" "500"
    expect(result).toContain('2');
    expect(result).toContain('500');
  });

  it('handles zero', () => {
    expect(formatCalories(0)).toBe('0');
  });

  it('handles negative values gracefully', () => {
    const result = formatCalories(-100);
    expect(result).toContain('100');
  });

  it('handles very large values', () => {
    const result = formatCalories(10000);
    expect(result).toContain('10');
    expect(result).toContain('000');
  });
});

describe('formatMacro', () => {
  it('formats to 1 decimal place', () => {
    expect(formatMacro(10.567)).toBe('10.6');
  });

  it('adds trailing zero when needed', () => {
    expect(formatMacro(10)).toBe('10.0');
  });

  it('handles zero', () => {
    expect(formatMacro(0)).toBe('0.0');
  });

  it('handles small fractional values', () => {
    // Note: JS toFixed uses banker's rounding — 0.15.toFixed(1) === '0.1'
    expect(formatMacro(0.15)).toBe('0.1');
    expect(formatMacro(0.16)).toBe('0.2');
    expect(formatMacro(0.04)).toBe('0.0');
  });

  it('handles large values', () => {
    expect(formatMacro(999.99)).toBe('1000.0');
  });

  it('handles negative values', () => {
    expect(formatMacro(-5.55)).toBe('-5.5');
  });
});
