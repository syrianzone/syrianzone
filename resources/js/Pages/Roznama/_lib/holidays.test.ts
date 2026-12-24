import { describe, expect, it } from 'vitest';
import { daysLeftLabel, holidaysForYear, nextHolidayFrom } from './holidays';

const on = (year: number, month: number, day: number) => new Date(year, month - 1, day);

describe('holidaysForYear', () => {
  it('lists Nowruz on 21 March (Decree 13 of 2026)', () => {
    const march21 = holidaysForYear(2027).filter((h) => h.date.getTime() === on(2027, 3, 21).getTime());
    expect(march21.map((h) => h.nameAr)).toEqual(['عيد النوروز', 'عيد الأم']);
  });

  it('starts Eid al-Fitr 2027 the day after the 29 days of the Ramadan table', () => {
    const eid = holidaysForYear(2027).find((h) => h.nameAr === 'عيد الفطر السعيد');
    expect(eid?.date).toEqual(on(2027, 3, 9));
  });

  it('marks a lunar date as expected until it is announced, never a fixed or Easter one', () => {
    const expected = (year: number) => holidaysForYear(year).filter((h) => h.isExpected).map((h) => h.nameAr);
    expect(expected(2026)).toEqual([]);
    expect(expected(2027)).toEqual(['عيد الفطر السعيد', 'عيد الأضحى المبارك', 'رأس السنة الهجرية', 'المولد النبوي الشريف']);
  });
});

describe('nextHolidayFrom', () => {
  it('names both holidays that share a day', () => {
    const next = nextHolidayFrom(on(2027, 3, 19));
    expect(next.nameAr).toBe('عيد النوروز وعيد الأم');
    expect(next.daysLeft).toBe(2);
  });

  it('stays expected when a lunar holiday shares its day with a fixed one', () => {
    const next = nextHolidayFrom(on(2038, 4, 17));
    expect(next.nameAr).toBe('عيد الجلاء والمولد النبوي الشريف');
    expect(next.isExpected).toBe(true);
  });

  it('looks into the next year once this year is over', () => {
    const next = nextHolidayFrom(on(2026, 12, 26));
    expect(next.date).toEqual(on(2027, 1, 1));
    expect(next.daysLeft).toBe(6);
  });
});

describe('daysLeftLabel', () => {
  it('counts days the way Arabic does', () => {
    expect([1, 2, 3, 10, 11, 46, 100].map(daysLeftLabel)).toEqual([
      'يوم واحد', 'يومان', '3 أيام', '10 أيام', '11 يوماً', '46 يوماً', '100 يوم',
    ]);
  });
});
