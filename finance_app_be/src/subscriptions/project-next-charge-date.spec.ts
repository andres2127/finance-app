import {
  projectNextChargeDate,
  todayInBogota,
} from './project-next-charge-date';

describe('Subscription charge projection', () => {
  it('uses midnight in Bogotá to determine the current calendar date', () => {
    expect(todayInBogota(new Date('2026-12-04T04:59:59.999Z'))).toBe(
      '2026-12-03',
    );
    expect(todayInBogota(new Date('2026-12-04T05:00:00.000Z'))).toBe(
      '2026-12-04',
    );
  });

  it.each([
    ['2026-12-04', 'monthly', '2026-12-04', '2026-12-04'],
    ['2027-01-01', 'yearly', '2026-12-04', '2027-01-01'],
    ['2025-01-15', 'monthly', '2026-12-16', '2027-01-15'],
    ['2026-01-31', 'monthly', '2026-02-01', '2026-02-28'],
    ['2026-01-31', 'monthly', '2026-02-28', '2026-02-28'],
    ['2026-01-31', 'monthly', '2026-03-01', '2026-03-31'],
    ['2028-01-31', 'monthly', '2028-02-01', '2028-02-29'],
    ['2024-02-29', 'yearly', '2027-02-28', '2027-02-28'],
    ['2024-02-29', 'yearly', '2027-03-01', '2028-02-29'],
  ] as const)(
    'projects %s (%s) on %s to %s',
    (base, frequency, today, expected) => {
      expect(projectNextChargeDate(base, frequency, today)).toBe(expected);
    },
  );
});
