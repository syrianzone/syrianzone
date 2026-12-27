import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GAMES_SAVE_KEYS } from '../scores';
import { moved, newBoard } from './board';
import { NEW_HERE, leftAt, readKept, resumed, writeKept } from './kept';
import { newMatch, offered, played, thrown, tossed, type Match } from './match';
import { heights } from './pieces';

let store: Map<string, string>;

beforeEach(() => {
  store = new Map();
  const localStorage = { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => void store.set(key, value) };
  vi.stubGlobal('window', { localStorage });
});
afterEach(() => vi.unstubAllGlobals());

const save = (value: unknown): void => void store.set(GAMES_SAVE_KEYS.tawla, JSON.stringify(value));
const watchers = { knower: 1, heeded: [2, 0] } as const;

describe('what the table remembers', () => {
  it('is new on a new device', () => {
    expect(readKept()).toEqual(NEW_HERE);
  });

  it('gives back the choices and the match', () => {
    const match = tossed(newMatch('franjieh'), [2, 4]);
    const kept = { ...NEW_HERE, kind: 'franjieh', level: 2, rival: 1, taught: true, waiting: leftAt(match, watchers) } as const;
    writeKept(kept);
    expect(readKept()).toEqual(kept);
    const back = resumed(readKept().waiting!);
    expect(back).toMatchObject({ kind: 'franjieh', phase: 'throw', turn: 1, board: newBoard('franjieh') });
    expect(back.pieces).toHaveLength(30);
  });

  it('keeps no match while the dice are on the board', () => {
    const match = thrown(tossed(newMatch('franjieh'), [4, 2]), [3, 1]);
    expect(leftAt(match, watchers)).toBeNull();
    expect(leftAt(played(match, offered(match)[0]), watchers)).toBeNull();
  });

  it('keeps the score of a game that has just ended, and the next one to play', () => {
    const lost: Match = { ...tossed(newMatch('franjieh'), [4, 2]), phase: 'over', won: { by: 1, points: 2, how: 'mars' }, score: [0, 2], games: 1 };
    expect(leftAt(lost, watchers)).toMatchObject({ score: [0, 2], phase: 'throw', turn: 1, games: 1, board: newBoard('franjieh') });
    expect(leftAt({ ...lost, score: [0, 3] }, watchers)).toBeNull();
  });

  it('keeps no match that nobody has begun', () => {
    expect(leftAt(newMatch('franjieh'), watchers)).toBeNull();
    expect(leftAt(tossed(newMatch('franjieh'), [4, 4]), watchers)).toBeNull();
  });

  it('puts whoever is held back under the others', () => {
    // One of theirs is out on their 20, and mine comes down on it.
    const out = moved(newBoard('mahbouseh'), 1, { from: 24, to: 20 });
    const board = moved(out, 0, { from: 24, to: 5 });
    const waiting = { ...leftAt(tossed(newMatch('mahbouseh'), [4, 2]), watchers)!, board };
    save({ ...NEW_HERE, waiting });
    const { pieces } = resumed(readKept().waiting!);
    const high = heights(pieces);
    expect(high.get(pieces.find(({ side, point }) => side === 1 && point === 20)!.id)).toBe(0);
    expect(high.get(pieces.find(({ side, point }) => side === 0 && point === 5)!.id)).toBe(1);
  });

  it.each([
    ['nothing', null],
    ['a word', 'x'],
    ['strange choices', { kind: 'chess', mode: 3, rival: 9, level: 'hard', taught: 1 }],
  ])('starts anew from %s', (_, value) => {
    save(value);
    expect(readKept()).toEqual(NEW_HERE);
  });

  it('leaves a match that cannot be', () => {
    const good = leftAt(tossed(newMatch('mahbouseh'), [4, 2]), watchers)!;
    const wrong = [
      { ...good, score: [3, 0] },
      { ...good, turn: 2 },
      { ...good, phase: 'move' },
      { ...good, board: { at: [[1]], held: [] } },
      { ...good, board: { ...good.board, at: [good.board.at[0].map((count) => count + 1), good.board.at[1]] } },
      { ...good, board: { ...good.board, held: [[3], []] } },
      // Both on one point, and nobody held there.
      { ...good, board: { ...good.board, at: [good.board.at[0].map((_, point) => (point === 1 ? 15 : 0)), good.board.at[1]] } },
    ];
    for (const waiting of wrong) {
      save({ ...NEW_HERE, waiting });
      expect(readKept().waiting).toBeNull();
    }
    save({ ...NEW_HERE, waiting: good });
    expect(readKept().waiting).toEqual(good);
  });
});
