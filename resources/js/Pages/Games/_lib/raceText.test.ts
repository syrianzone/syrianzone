import { describe, expect, it } from 'vitest';
import * as barsis from './barsis';
import * as ludo from './ludo';
import type { CardTable } from '@/Domain/cards/types';
import { describeRace, describeRaceChange, eventText, homeCounts, poolGroups, poolLabel, throwLabel } from './raceText';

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
    expect(eventText(thrown, names)).toBe('رمية سامي: بنج: 25 وخال، دواق: 2');
    expect(eventText(barsis.move(thrown, 0, 1), names)).toBe('حجر سامي نزل إلى اللوح');

    const noMove = ludo.roll(ludo.createGame(2), 3);
    expect(eventText(noMove, names)).toBe('رمية سامي: 3، ولا حركة');
    const out = ludo.move(ludo.roll(ludo.createGame(2), 6), 0);
    expect(eventText(out, names)).toBe('قطعة سامي خرجت من البيت');
    const four = ludo.roll({ ...ludo.createGame(2), pieces: [[3, -1, -1, -1], [33, -1, -1, -1]] }, 4);
    expect(eventText(four, names)).toBe('رمية سامي: 4');
    expect(eventText(ludo.move(four, 0), names)).toBe('قطعة سامي مشت 4 خانات، وأعادت قطعة إلى البيت');
  });

  it('tells what the die and the board did for everyone, and when it is your turn', () => {
    const names = ['أنت', 'رامي'];
    const start = ludo.createGame(2);
    const mine = ludo.roll(start, 3);
    expect(describeRace(start, mine, names)).toBe('رميتك: 3، ولا حركة');
    const theirs = ludo.roll(mine, 2);
    expect(describeRace(mine, theirs, names)).toBe('رمية رامي: 2، ولا حركة، دورك');
    const six = ludo.roll(start, 6);
    expect(describeRace(six, ludo.move(six, 0), names)).toBe('قطعتك خرجت من البيت، دورك');
    const shells = barsis.roll(barsis.createGame(2), [2]);
    expect(describeRace(barsis.createGame(2), shells, names)).toBe('رميتك: دواق: 2');
  });

  it('tells a second throw like the first from silence', () => {
    const stuck = { ...ludo.createGame(2), pieces: [[53, 56, 56, 56], [-1, -1, -1, -1]] };
    const once = ludo.roll(stuck, 6);
    const twice = ludo.roll(once, 6);
    expect(twice.last).toEqual(once.last);
    expect(describeRace(once, twice, ['أنت', 'رامي'])).toBe('مرة أخرى، رميتك: 6، ولا حركة');
  });

  it('says why a third six passes the turn', () => {
    const names = ['أنت', 'رامي'];
    const twice = { ...ludo.createGame(2), pieces: [[4, -1, -1, -1], [-1, -1, -1, -1]], sixes: 2 };
    expect(describeRace(twice, ludo.roll(twice, 6), names)).toBe('رميتك: 6 للمرة الثالثة على التوالي، فانتقل الدور');
  });

  it('tells the reader online when the computer has their seat', () => {
    const seat = (n: number, away = false): CardTable['seats'][number] => ({ seat: n, player: null, bot: false, away });
    const table = (away: boolean): CardTable =>
      ({ code: 'A', game: 'ludo', status: 'active', step: 1, turn: 0, my_seat: 0, teams: false, state: null, seats: [seat(0, away), seat(1)] }) as unknown as CardTable;
    expect(describeRaceChange(table(false), table(true))).toBe('الحاسوب يلعب عنك');
    expect(describeRaceChange(table(true), table(true))).toBe('');
  });

  it('shows a value thrown three times once, at the place the rules offer it', () => {
    expect(poolGroups([25, 1, 25, 1, 25, 1, 2])).toEqual([
      { value: 25, index: 0, count: 3 },
      { value: 1, index: 1, count: 3 },
      { value: 2, index: 6, count: 1 },
    ]);
  });

  it('counts the pieces home', () => {
    const state = { ...ludo.createGame(2), pieces: [[56, 56, 3, -1], [-1, -1, -1, 56]] };
    expect(homeCounts(state)).toEqual([2, 1]);
  });
});
