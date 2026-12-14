import { describe, expect, it } from 'vitest';
import * as barsis from './barsis';
import * as ludo from './ludo';
import { eventText, homeCounts, poolLabel, throwLabel } from './raceText';

describe('race wording', () => {
  it('names the throws and the khal', () => {
    expect(throwLabel(1)).toBe('دست: 10 وخال');
    expect(throwLabel(6)).toBe('بارا: 12');
    expect(poolLabel(1)).toBe('خال');
    expect(poolLabel(25)).toBe('25');
  });

  it('says what the last action did', () => {
    const names = ['سامي', 'رنا'];
    const thrown = barsis.roll(barsis.createGame(2), [5, 2]);
    expect(eventText(thrown, names)).toBe('سامي رمى الودع: بنج: 25 وخال، دواق: 2');
    expect(eventText(barsis.move(thrown, 0, 1), names)).toBe('سامي حرّك حجراً إلى اللوح');

    const noMove = ludo.roll(ludo.createGame(2), 3);
    expect(eventText(noMove, names)).toBe('سامي رمى 3 ولا حركة له');
    const out = ludo.move(ludo.roll(ludo.createGame(2), 6), 0);
    expect(eventText(out, names)).toBe('سامي حرّك قطعة خارج البيت');
  });

  it('counts the pieces home', () => {
    const state = { ...ludo.createGame(2), pieces: [[56, 56, 3, -1], [-1, -1, -1, 56]] };
    expect(homeCounts(state)).toEqual([2, 1]);
  });
});
