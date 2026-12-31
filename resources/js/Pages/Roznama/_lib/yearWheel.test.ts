import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { contrastRatio } from '@/Lib/themeTokens.testing';
import { variableHolidays } from './variableHolidays';
import {
  EVENTS, HIJRI_STARTS, MAX_PERSONAL_DATES, addMonths, dayOf, decodeState, emptyState, encodeState, hijri,
  hijriMonthLength, hijriText, isoOf, mergeStates, parsePersonalDate, parseState, personalStarts, relativeText,
  seasonOf, truncateChars, utc, viewRange, wheelEvents, type PersonalDate,
} from './yearWheel';
import { dayAtPoint, posterMarkup, wheelMarkup, angleOf } from './yearWheelSvg';

const wedding: PersonalDate = { n: 'عرسي', d: '2027-07-10', h: 0, l: 1, r: 0, c: 5 };
const of = (name: string) => EVENTS.find((e) => e.n === name)!;

describe('calendar', () => {
  it('starts every Hijri month where Umm al-Qura does', () => {
    const format = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura-nu-latn', { timeZone: 'UTC', day: 'numeric', month: 'numeric' });
    HIJRI_STARTS.forEach((start, i) => {
      const parts = Object.fromEntries(format.formatToParts(new Date(start * 86_400_000)).map((p) => [p.type, p.value]));
      expect([Number(parts.day), Number(parts.month)], isoOf(start)).toEqual([1, (i % 12) + 1]);
    });
  });

  it('gives the same 2027 lunar holidays as the Roznama', () => {
    const roznama = variableHolidays(2027);
    for (const [id, name] of [
      ['eid-fitr', 'عيد الفطر'], ['eid-adha', 'عيد الأضحى'], ['hijri-new-year', 'رأس السنة الهجرية 1449'], ['mawlid', 'يوم المولد النبوي'],
    ] as const) {
      const at = utc(dayOf(of(name).s));
      expect(roznama[id], name).toEqual([{ month: at.getUTCMonth() + 1, day: at.getUTCDate() }]);
    }
  });

  it('moves the Hijri date with the sighting adjustment', () => {
    const eid = dayOf('2027-03-09');
    expect(hijriText(eid, 0, true)).toBe('1 شوال 1448');
    expect(hijriText(eid + 1, 1)).toBe('1 شوال');
    expect(hijri(eid, 1)).toMatchObject({ day: 29, month: 8 });
    const moved = wheelEvents({ ...emptyState(), off: 1 });
    expect(moved.find((e) => e.name === 'عيد الفطر')?.start).toBe(eid + 1);
    expect(moved.find((e) => e.name === 'يوم الجلاء')?.start).toBe(dayOf('2027-04-17'));
  });

  it('knows the seasons, month steps and relative wording', () => {
    expect(seasonOf(dayOf('2027-03-19'))).toBe('winter');
    expect(seasonOf(dayOf('2027-03-20'))).toBe('spring');
    expect(isoOf(addMonths(dayOf('2027-01-31'), 1))).toBe('2027-02-28');
    expect([0, 1, 2, 3, 11, -2, 100, 103].map((n) => relativeText(1000 + n, 1000)))
      .toEqual(['اليوم', 'بعد يوم واحد', 'بعد يومين', 'بعد 3 أيام', 'بعد 11 يوماً', 'قبل يومين', 'بعد 100 يوم', 'بعد 103 أيام']);
  });
});

describe('events', () => {
  it('shows only the period, in order, numbered from one', () => {
    for (const v of ['y', 's'] as const) {
      const [from, to] = viewRange(v);
      const events = wheelEvents({ v, off: 0, p: [wedding] });
      expect(events.map((e) => e.no)).toEqual(events.map((_, i) => i + 1));
      expect(events.every((e) => e.end >= from && e.start <= to)).toBe(true);
      expect(events.some((e) => e.name === 'عرسي')).toBe(true);
    }
    expect(wheelEvents({ ...emptyState(), p: [wedding] }, false).some((e) => e.category === 'p')).toBe(false);
  });

  it('repeats a personal date in either calendar', () => {
    expect(personalStarts({ ...wedding, r: 1 }, 0).map(isoOf)).toEqual(['2026-07-10', '2027-07-10']);
    expect(personalStarts({ ...wedding, h: 1, d: '1448-10-01', r: 1 }, 0).map(isoOf)).toContain('2027-03-09');
  });
});

describe('saved state and links', () => {
  it('survives the round trip through a link', () => {
    const state = parseState({ v: 's', off: -1, p: [wedding] });
    const code = encodeState(state);
    expect(code).toMatch(/^[\w-]+$/);
    expect(decodeState(code)).toEqual(state);
    expect(() => decodeState('%%%')).toThrow();
  });

  it('rejects invalid Hijri day 30 in 29-day months and converts dates outside HIJRI_STARTS', () => {
    // Ramadan 1448 has 29 days (2027-02-08 to 2027-03-08).
    expect(hijriMonthLength(1448, 9)).toBe(29);
    expect(parsePersonalDate({ ...wedding, h: 1, d: '1448-09-30' })).toBeNull();
    expect(parsePersonalDate({ ...wedding, h: 1, d: '1448-09-29' })).not.toBeNull();
    // Outside HIJRI_STARTS: must never extrapolate day > 30.
    const far = hijri(dayOf('2028-02-29'), 0);
    expect(far.day).toBeGreaterThanOrEqual(1);
    expect(far.day).toBeLessThanOrEqual(30);
    expect(far.year).toBe(1449);
  });

  it('truncates by Unicode code points without splitting surrogate pairs', () => {
    const emojis = '🎉'.repeat(45);
    const truncated = truncateChars(emojis, 40);
    expect(truncated).toBe('🎉'.repeat(40));
    expect(truncated.isWellFormed()).toBe(true);
    const withEllipsis = truncateChars(emojis, 30, true);
    expect(withEllipsis).toBe(`${'🎉'.repeat(29)}…`);
    expect(withEllipsis.isWellFormed()).toBe(true);
  });

  it('drops what it cannot trust', () => {
    expect(parseState(null)).toEqual(emptyState());
    expect(parseState({ v: 'x', off: 9, p: 'no' })).toEqual(emptyState());
    for (const bad of [{ n: '' }, { d: '2027-02-30' }, { d: '2027-13-01' }, { d: 'x' }]) {
      expect(parsePersonalDate({ ...wedding, ...bad })).toBeNull();
    }
    expect(parsePersonalDate({ ...wedding, l: 9999, c: 99, r: 'yes' })).toMatchObject({ l: 120, c: 0, r: 1 });
    expect(parseState({ p: Array(500).fill(wedding) }).p).toHaveLength(MAX_PERSONAL_DATES);
  });

  it('adds a shared wheel without repeats', () => {
    const other = { ...wedding, n: 'سفر' };
    expect(mergeStates({ ...emptyState(), p: [wedding] }, { v: 's', off: 1, p: [wedding, other] }))
      .toEqual({ v: 's', off: 0, p: [wedding, other] });
  });
});

describe('drawing', () => {
  it('finds the day under a point, for every day', () => {
    const range = viewRange('y');
    for (let day = range[0]; day <= range[1]; day++) {
      const angle = angleOf(day + 0.5, range);
      expect(dayAtPoint(0.5 + 0.45 * Math.sin(angle), 0.55 - 0.45 * Math.cos(angle), range)).toBe(day);
    }
    expect(dayAtPoint(0.5, 0.55, range)).toBeNull();
    expect(dayAtPoint(0, 0, range)).toBeNull();
  });

  it('never lets a name become markup or invalid XML', () => {
    const state = parseState({ p: [{ ...wedding, n: '<img src=x onerror=a>\u0000' }] });
    const events = wheelEvents(state);
    const poster = posterMarkup(state, events, true);
    expect(poster).not.toContain('<img');
    expect(poster).not.toContain('\u0000');
    expect(wheelMarkup(state, events, { ramadan: true })).not.toContain('onerror');
  });
});

describe('palette', () => {
  const css = readFileSync(fileURLToPath(new URL('../yearWheel.css', import.meta.url)), 'utf8');
  const tokens = (from: number) => Object.fromEntries(
    [...css.slice(css.indexOf('{', from), css.indexOf('}', from)).matchAll(/--yw-([\w-]+): ([^;]+);/g)].map((m) => [m[1], m[2]]),
  );
  it.each([['light', css.indexOf('.yw {')], ['dark', css.indexOf('.yw[data-scheme="dark"] {')]])('keeps %s text readable on every colour', (_, from) => {
    const t = tokens(from as number);
    const pairs = [['on-holiday', 'holiday'], ['on-saffron', 'saffron']];
    for (let i = 0; i < 12; i++) pairs.push(['on-g', `g${i}`], ['on-m', `m${i}`]);
    for (let i = 0; i < 6; i++) pairs.push(['on-p', `p${i}`]);
    for (const [text, fill] of pairs) expect(contrastRatio(t[text], t[fill]), `${text} on ${fill}`).toBeGreaterThanOrEqual(4.5);
  });
});
