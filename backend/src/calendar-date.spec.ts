import { parseCalendarDate } from './calendar-date';

describe('parseCalendarDate', () => {
  it.each(['2026-02-31', '2026-02-29', '2026-04-31', '2026-13-01', '2026-01-01x'])(
    'rejects the invalid civil date %s',
    (day) => expect(parseCalendarDate(day, 12)).toBeNull(),
  );

  it('preserves a valid leap day and the chosen UTC hour', () => {
    expect(parseCalendarDate('2028-02-29')?.toISOString()).toBe('2028-02-29T00:00:00.000Z');
    expect(parseCalendarDate('2028-02-29', 12)?.toISOString()).toBe('2028-02-29T12:00:00.000Z');
  });
});
