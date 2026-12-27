import { describe, expect, it } from 'vitest';
import { BAR, CHECKERS, OFF, START, isLocked, type Side } from './board';
import { throwDice, type Throw } from './dice';
import { TARGET, canUndo, isFinished, newMatch, nextGame, offered, passed, played, thrown, tossed, undone, type Match } from './match';
import { heights, piecesOf } from './pieces';

const begun = (kind: Match['kind'], turn: Side = 0): Match => tossed(newMatch(kind), turn === 0 ? [5, 2] : [2, 5]);

/** The pieces and the counts say the same. */
function agree({ board, pieces }: Match): void {
  for (const side of [0, 1] as const) {
    const at = Array<number>(BAR + 1).fill(0);
    for (const piece of pieces) if (piece.side === side) at[piece.point] += 1;
    expect(at).toEqual(board.at[side]);
  }
  expect(new Set(pieces.map(({ id }) => id)).size).toBe(CHECKERS * 2);
}

describe('who begins', () => {
  it('is whoever throws the larger, and a tie is thrown again', () => {
    expect(tossed(newMatch('franjieh'), [3, 3])).toMatchObject({ phase: 'start', toss: [3, 3] });
    expect(tossed(newMatch('franjieh'), [2, 6])).toMatchObject({ phase: 'throw', turn: 1 });
  });
});

describe('a turn', () => {
  it('plays both dice and passes', () => {
    const first = thrown(begun('mahbouseh'), [4, 2]);
    expect(offered(first).map(({ die }) => die).sort()).toEqual([2, 4]);
    const one = played(first, offered(first)[0]);
    expect(one.phase).toBe('move');
    const two = played(one, offered(one)[0]);
    expect(two).toMatchObject({ phase: 'played', left: [] });
    expect(passed(two)).toMatchObject({ phase: 'throw', turn: 1, dice: null, before: [] });
    agree(two);
  });

  it('can be taken back to its start, and no further', () => {
    const first = thrown(begun('franjieh'), [3, 3]);
    let match = first;
    while (match.phase === 'move') match = played(match, offered(match)[0]);
    expect(match.before).toHaveLength(4);
    while (canUndo(match)) match = undone(match);
    expect(match.board).toEqual(first.board);
    expect(match.pieces).toEqual(first.pieces);
    expect(match.left).toEqual(first.left);
    expect(undone(match)).toBe(match);
  });

  it('forgets a checker that was caught and let go again', () => {
    const start = begun('franjieh');
    // The rival leaves one alone on my eighteen.
    const board = { ...start.board, at: [start.board.at[0], start.board.at[1].map((count, point) => count + (point === 7 ? 1 : point === 6 ? -1 : 0))] as [number[], number[]] };
    const pieces = start.pieces.map((piece) => (piece.id === start.pieces.find(({ side, point }) => side === 1 && point === 6)!.id ? { ...piece, point: 7 } : piece));
    const match = thrown({ ...start, board, pieces }, [6, 1]);
    const hit = played(match, offered(match).find(({ from, die }) => from === START && die === 6)!);
    expect(hit.caught).toEqual([1, 0]);
    expect(hit.board.at[1][BAR]).toBe(1);
    agree(hit);
    expect(undone(hit).caught).toEqual([0, 0]);
  });

  it('forgets the one it caught, though it let another go with the same move', () => {
    const at = (places: Record<number, number>): number[] => Array.from({ length: BAR + 1 }, (_, point) => places[point] ?? 0);
    const start = begun('mahbouseh');
    const board = { ...start.board, at: [at({ 10: 1, [START]: 14 }), at({ 15: 1, 18: 1, [START]: 13 })] as [number[], number[]], held: [[], [15]] as [number[], number[]] };
    const match = thrown({ ...start, board, pieces: piecesOf(board) }, [3, 1]);
    const hit = played(match, offered(match).find(({ from, die }) => from === 10 && die === 3)!);
    expect(hit).toMatchObject({ caught: [1, 0], board: { held: [[], [18]] } });
    expect(undone(hit).caught).toEqual([0, 0]);
  });

  it('is lost when nothing can be played', () => {
    const start = begun('mahbouseh');
    // Everyone of theirs stands in front of my start.
    const wall = Array<number>(BAR + 1).fill(0);
    for (const point of [2, 3, 4, 5, 6, 7]) wall[point] = 2;
    wall[8] = 3;
    const stuck = thrown({ ...start, board: { ...start.board, at: [start.board.at[0], wall] } }, [6, 5]);
    expect(stuck.phase).toBe('stuck');
    expect(offered(stuck)).toEqual([]);
    expect(passed(stuck)).toMatchObject({ phase: 'throw', turn: 1 });
  });
});

describe('a match', () => {
  it.each(['mahbouseh', 'franjieh'] as const)('of %s goes to three glasses', (kind) => {
    let match = tossed(newMatch(kind), throwDice());
    for (let step = 0; step < 60_000 && !(match.phase === 'over' && isFinished(match)); step += 1) {
      if (match.phase === 'start') match = tossed(match, throwDice());
      else if (match.phase === 'throw') match = thrown(match, throwDice());
      else if (match.phase === 'move') {
        const all = offered(match);
        match = played(match, all[Math.floor(Math.random() * all.length)]);
        agree(match);
      } else if (match.phase === 'over') match = nextGame(match);
      else match = passed(match);
    }
    expect(Math.max(...match.score)).toBeGreaterThanOrEqual(TARGET);
    expect(Math.min(...match.score)).toBeLessThan(TARGET);
    expect(match.games).toBeGreaterThan(1);
  });

  it('lets the winner of a game throw first in the next', () => {
    const match: Match = { ...begun('franjieh'), phase: 'over', won: { by: 1, points: 2, how: 'mars' }, score: [1, 2] };
    expect(nextGame(match)).toMatchObject({ phase: 'throw', turn: 1, score: [1, 2], won: null, dice: null });
  });

  it('gives nobody a glass when the board is locked', () => {
    const at = (): number[] => Array.from({ length: BAR + 1 }, (_, point) => (point === 1 ? 14 : point === 23 ? 1 : 0));
    const start = begun('mahbouseh');
    const board = { ...start.board, at: [at(), at()] as [number[], number[]], held: [[23], [23]] as [number[], number[]] };
    expect(isLocked(board)).toBe(true);
    const over = passed(thrown({ ...start, board }, [6, 5] satisfies Throw));
    expect(over).toMatchObject({ phase: 'over', won: null, score: [0, 0] });
    expect(nextGame(over).phase).toBe('start');
  });
});

describe('how high they stand', () => {
  it('puts whoever is held under the others', () => {
    const pieces = [
      { id: 0, side: 0 as Side, point: 7, since: 9 },
      { id: 1, side: 1 as Side, point: 18, since: 2 },
      { id: 2, side: 0 as Side, point: 7, since: 5 },
      { id: 3, side: 0 as Side, point: OFF, since: 1 },
    ];
    const high = heights(pieces);
    expect([0, 1, 2, 3].map((id) => high.get(id))).toEqual([2, 0, 1, 0]);
  });
});
