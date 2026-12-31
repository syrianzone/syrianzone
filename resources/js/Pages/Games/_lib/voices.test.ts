import { describe, expect, it } from 'vitest';
import { FULL_TABLE, REST_MS, pickLine, type Heard, type Line, type Moment } from './voices';

const always = (seat: number, moment: Moment) => [{ seat, moment, chance: 1 }];
/** What comes out of the same moment `times` over, `apart` milliseconds from one to the next. */
const over = (times: number, seat: number, moment: Moment, apart = REST_MS): (Line | null)[] => {
  let heard: Heard = {};
  return Array.from({ length: times }, (_, i) => {
    const line = pickLine(always(seat, moment), heard, i * apart, FULL_TABLE, () => 0);
    if (line) heard = { ...heard, [line.text]: i * apart };
    return line;
  });
};

describe('what the computer players say', () => {
  it('gives each of them their own words for the same moment, the known one first', () => {
    expect([1, 2, 3].map((seat) => over(1, seat, 'fell')[0]?.text)).toEqual(['أنا خرجي أعمل اللعبة، مو ألعبها', 'أخطاء لوجستية.', 'حصل…']);
    expect(over(1, 2, 'wonMatch')[0]?.text).toBe('يتصلون بكم من المكتب غداً.');
  });

  it('says every line for a moment before one comes back, the oldest first', () => {
    const texts = over(10, 2, 'wonMatch').map((line) => line?.text);
    expect(new Set(texts.slice(0, 5)).size).toBe(5);
    expect(texts.slice(5)).toEqual(texts.slice(0, 5));
  });

  it('keeps quiet rather than say the same thing twice in a match', () => {
    const lines = over(30, 2, 'waiting', 20_000);
    expect(lines.slice(0, 4).every(Boolean)).toBe(true);
    expect(lines.slice(4)).toEqual(Array(26).fill(null));
  });

  it('goes by who sits in the seat, not by the seat', () => {
    // Two at a race board: Makdous has seat 1, and nobody else is there to answer.
    const line = pickLine(always(1, 'kitchen'), {}, 0, [0, 2], () => 0);
    expect(line).toEqual({ seat: 1, text: 'يتصلون بكم من المطبخ.', sour: false });
    expect(pickLine(always(1, 'wonMatch'), {}, 0, [0, 2], () => 0)?.answer).toBeUndefined();
  });

  it('lets another player answer a famous last word', () => {
    const [first, second] = over(2, 2, 'wonMatch');
    expect(first?.answer).toMatchObject({ seat: 1, sour: false });
    expect(second?.answer).toBeUndefined();
  });

  it('stays quiet when the draw is lost, and looks sorry when it went badly', () => {
    expect(pickLine([{ seat: 1, moment: 'fell', chance: 0.9 }], {}, 0, FULL_TABLE, () => 0.95)).toBeNull();
    expect(over(1, 1, 'fell')[0]?.sour).toBe(true);
    expect(over(1, 1, 'made')[0]?.sour).toBe(false);
  });
});
