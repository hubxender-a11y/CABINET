export function parseCalendarDate(day: string, hour: 0 | 12 = 0): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const date = new Date(day + (hour === 12 ? 'T12:00:00.000Z' : 'T00:00:00.000Z'));
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === day
    ? date
    : null;
}
