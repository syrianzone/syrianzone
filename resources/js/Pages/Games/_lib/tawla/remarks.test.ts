import { describe, expect, it } from 'vitest';
import { newBoard } from './board';
import { resumed } from './kept';
import { newMatch, offered, played, thrown, tossed, undone, type Match } from './match';
import { pickRemark, remarksOn, type Remark } from './remarks';

const moments = (remarks: readonly Remark[]): string[] => remarks.map(({ words }) => `${words.who} ${words.moment}`);
const begun = (turn: 0 | 1, kind: Match['kind'] = 'franjieh'): Match => tossed(newMatch(kind), turn === 0 ? [5, 2] : [2, 5]);
const first = (): number => 0;

describe('what is said', () => {
  it('about a throw, only when it is a great or a poor one', () => {
    expect(moments(remarksOn(begun(1), thrown(begun(1), [6, 6]), 0, first))).toEqual(['rival greatThrow']);
    expect(moments(remarksOn(begun(0), thrown(begun(0), [2, 1]), 0, first))).toEqual(['0 poorThrow']);
    expect(remarksOn(begun(0), thrown(begun(0), [4, 2]), 0, first)).toEqual([]);
  });

  it('about a hit, by whoever did it and by a watcher', () => {
    const board = newBoard('franjieh');
    // A lone checker of theirs, on our five.
    const at = [board.at[0], board.at[1].map((count, point) => (point === 24 ? 1 : point === 20 ? 1 : count))] as const;
    const start = thrown(resumed({ ...begun(0), board: { ...board, at }, knower: 0, heeded: [0, 0] }), [3, 1]);
    const move = offered(start).find(({ to }) => to === 5)!;
    expect(moments(remarksOn(start, played(start, move), 0, first)).slice(0, 2)).toEqual(['rival hit', '0 rivalCaught']);
  });

  it('when a move is taken back', () => {
    const start = thrown(begun(0), [3, 1]);
    const one = played(start, offered(start)[0]);
    expect(moments(remarksOn(one, undone(one), 0, first))).toEqual(['rival takenBack']);
  });

  it('for certain at the end of a game, and otherwise at the end of the match', () => {
    const before = begun(0);
    const over = (score: Match['score'], by: 0 | 1, points: 1 | 2): Match => ({ ...before, phase: 'over', score, won: { by, points, how: points === 2 ? 'mars' : 'plain' } as Match['won'] });
    expect(remarksOn(before, over([0, 1], 1, 1), 0)).toEqual([{ words: { who: 'rival', moment: 'wonGame' }, chance: 1 }]);
    expect(moments(remarksOn(before, over([2, 0], 0, 2), 0))).toEqual(['rival lostTwo']);
    expect(moments(remarksOn(before, over([3, 0], 0, 1), 0))).toEqual(['rival lostMatch']);
  });

  it('is the first to win its draw, or nothing', () => {
    const some: Remark[] = [
      { words: { who: 0, moment: 'gossip' }, chance: 0.2 },
      { words: { who: 1, moment: 'gossip' }, chance: 0.9 },
    ];
    expect(pickRemark(some, () => 0.5)).toBe(some[1]);
    expect(pickRemark(some, () => 0.95)).toBeNull();
  });
});
