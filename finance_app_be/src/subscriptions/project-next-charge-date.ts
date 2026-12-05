import type { SubscriptionFrequency } from './subscription-frequency';

const bogotaDate = new Intl.DateTimeFormat('en', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function todayInBogota(now: Date): string {
  const parts = bogotaDate.formatToParts(now);
  const year = parts.find(({ type }) => type === 'year').value.padStart(4, '0');
  const month = parts.find(({ type }) => type === 'month').value;
  const day = parts.find(({ type }) => type === 'day').value;
  return `${year}-${month}-${day}`;
}

export function projectNextChargeDate(
  base: string,
  frequency: SubscriptionFrequency,
  today: string,
): string {
  return chargeDateAt(
    base,
    frequency,
    firstChargeCycleOnOrAfter(base, frequency, today),
  );
}

export function firstChargeCycleOnOrAfter(
  base: string,
  frequency: SubscriptionFrequency,
  date: string,
): number {
  if (base >= date) return 0;

  const [baseYear, baseMonth] = base.split('-').map(Number);
  const [currentYear, currentMonth] = date.split('-').map(Number);
  const elapsedMonths =
    (currentYear - baseYear) * 12 + currentMonth - baseMonth;
  // Jump to the nearest cycle, then compare its exact calendar day.
  const cycle = Math.floor(elapsedMonths / (frequency === 'yearly' ? 12 : 1));
  return chargeDateAt(base, frequency, cycle) >= date ? cycle : cycle + 1;
}

export function chargeDateAt(
  base: string,
  frequency: SubscriptionFrequency,
  cycle: number,
): string {
  const [baseYear, baseMonth, originalDay] = base.split('-').map(Number);
  const baseMonthIndex = baseYear * 12 + baseMonth - 1;
  const cycleMonths = frequency === 'yearly' ? 12 : 1;
  // Each occurrence uses the original day, even after a shorter month.
  const monthIndex = baseMonthIndex + cycle * cycleMonths;
  const year = Math.floor(monthIndex / 12);
  const month = (monthIndex % 12) + 1;
  const lastDay = new Date(0);
  lastDay.setUTCFullYear(year, month, 0);
  const day = Math.min(originalDay, lastDay.getUTCDate());
  return [
    String(year).padStart(4, '0'),
    String(month).padStart(2, '0'),
    String(day).padStart(2, '0'),
  ].join('-');
}
