import { describe, expect, it } from 'vitest';
import { BAR, nameOf, newBoard, type Board } from './board';
import { adviceFor, verdictOn } from './advice';
import { newMatch, played, thrown, tossed, type Match } from './match';
import { considered, judged } from './players';

const names = (turns: readonly { board: Board }[]): string[] => turns.map(({ board }) => nameOf(board));

/** Our last checker on `from`, and all their home shut. */
const lastOne = (from: number): Board => ({
  kind: 'franjieh',
  at: [
    Array.from({ length: BAR + 1 }, (_, point) => (point === from ? 1 : point === 0 ? 14 : 0)),
    Array.from({ length: BAR + 1 }, (_, point) => (point > 0 && point < 7 ? 2 : point === 0 ? 3 : 0)),
  ],
  held: [[], []],
});

describe('what the two watchers would play', () => {
  it('is the best from the one who knows, and one of the worse half from the other', () => {
    const board = newBoard('franjieh');
    const all = names(considered(board, 0, [6, 1]));
    for (const knower of [0, 1] as const) {
      const advice = names(adviceFor(board, 0, [6, 1], knower)!);
      expect(advice[knower]).toBe(all[0]);
      expect(all.indexOf(advice[1 - knower])).toBeGreaterThanOrEqual(all.length / 2);
    }
  });

  it('is the same when there is one way to play, and nothing when there is none', () => {
    const [one, two] = adviceFor(lastOne(12), 0, [6, 3], 0)!;
    expect(nameOf(one.board)).toBe(nameOf(two.board));
    // It waits to come in, and their home is shut.
    expect(adviceFor(lastOne(BAR), 0, [6, 3], 1)).toBeNull();
  });
});

describe('what the one who knows says of a turn', () => {
  const begun: Match = thrown(tossed(newMatch('franjieh'), [5, 2]), [3, 1]);
  const after = (index: number): Match => judged(begun.board, 0, [3, 1]).at(index)!.moves.reduce(played, begun);

  it('praises the best and scolds the worst', () => {
    expect(verdictOn(after(0))).toBe('praise');
    expect(verdictOn(after(-1))).toBe('scold');
  });

  it('is nothing in the middle of a turn, or when there was nothing to choose', () => {
    expect(verdictOn(begun)).toBeNull();
    const before = { ...begun, dice: [6, 3], left: [6, 3], board: lastOne(12) } satisfies Match;
    const [only] = judged(before.board, 0, [6, 3]);
    expect(verdictOn({ ...before, phase: 'played', left: [], board: only.board, before: [before] })).toBeNull();
  });
});
