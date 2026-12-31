import { describe, expect, it } from 'vitest';
import {
  CELLS,
  COLS,
  ROWS,
  canPlay,
  chooseMove,
  decodeMoves,
  encodeMoves,
  isOver,
  landingRow,
  newGame,
  openColumns,
  play,
  replay,
  undo,
  winningLine,
  type ArbaaState,
  type Cell,
} from './arbaa';
import type { Level } from './levels';

/** Play columns (0-based) from a new game, failing the test on an illegal one. */
function game(moves: number[]): ArbaaState {
  const state = replay(moves);
  if (!state) throw new Error(`illegal sequence ${moves.join(',')}`);
  return state;
}

const at = (row: number, col: number) => row * COLS + col;

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

// A full board with no four in a row anywhere: columns filled in pairs so the
// colours alternate in blocks of two down every column and along every row.
const DRAWN = [0, 1, 0, 1, 0, 1, 1, 0, 1, 0, 1, 0, 2, 3, 2, 3, 2, 3, 3, 2, 3, 2, 3, 2, 4, 5, 4, 5, 4, 5, 5, 4, 5, 4, 5, 4, 6, 6, 6, 6, 6, 6];

describe('dropping discs', () => {
  it('starts empty with the first player to move', () => {
    const state = newGame();
    expect(state.board).toHaveLength(CELLS);
    expect(state.board.every((cell) => cell === 0)).toBe(true);
    expect(state.turn).toBe(1);
    expect(isOver(state)).toBe(false);
  });

  it('lands a disc on the lowest empty cell and stacks the next on top', () => {
    const state = game([3, 3]);
    expect(state.board[at(ROWS - 1, 3)]).toBe(1);
    expect(state.board[at(ROWS - 2, 3)]).toBe(2);
    expect(state.turn).toBe(1);
    expect(landingRow(state.board, 3)).toBe(ROWS - 3);
  });

  it('refuses a full column and a column off the board', () => {
    const full = game([0, 0, 0, 0, 0, 0]);
    expect(landingRow(full.board, 0)).toBe(-1);
    expect(canPlay(full, 0)).toBe(false);
    expect(play(full, 0)).toBeNull();
    expect(play(full, -1)).toBeNull();
    expect(play(full, COLS)).toBeNull();
    expect(play(full, 1.5)).toBeNull();
    expect(openColumns(full)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('does not mutate the state it was given', () => {
    const before = game([2]);
    const snapshot = JSON.stringify(before);
    play(before, 4);
    expect(JSON.stringify(before)).toBe(snapshot);
  });
});

describe('winning', () => {
  it('detects a horizontal four', () => {
    const state = game([0, 0, 1, 1, 2, 2, 3]);
    expect(state.winner).toBe(1);
    expect(state.line).toEqual([at(5, 0), at(5, 1), at(5, 2), at(5, 3)]);
  });

  it('detects a vertical four', () => {
    const state = game([4, 5, 4, 5, 4, 5, 4]);
    expect(state.winner).toBe(1);
    expect(state.line).toEqual([at(2, 4), at(3, 4), at(4, 4), at(5, 4)]);
  });

  it('detects a rising diagonal four', () => {
    // Player 1 builds (5,0) (4,1) (3,2) (2,3).
    const state = game([0, 1, 1, 2, 2, 3, 2, 3, 3, 6, 3]);
    expect(state.winner).toBe(1);
    expect(state.line).toEqual([at(2, 3), at(3, 2), at(4, 1), at(5, 0)]);
  });

  it('detects a falling diagonal four for the second player', () => {
    // Player 2 builds (2,0) (3,1) (4,2) (5,3).
    const state = game([0, 3, 2, 2, 1, 1, 0, 0, 6, 1, 6, 0]);
    expect(state.winner).toBe(2);
    expect(state.line).toEqual([at(2, 0), at(3, 1), at(4, 2), at(5, 3)]);
  });

  it('marks every cell of a line longer than four', () => {
    // The last disc fills the gap in 0 1 _ 3 4 on the bottom row: five in a row.
    const state = game([0, 0, 1, 1, 3, 3, 4, 4, 2]);
    expect(state.winner).toBe(1);
    expect(state.line).toEqual([at(5, 0), at(5, 1), at(5, 2), at(5, 3), at(5, 4)]);
  });

  it('marks both lines when one disc completes two', () => {
    // A crafted board: the disc at (5,3) ends a row of four and a column of four.
    const board: Cell[] = Array<Cell>(CELLS).fill(0);
    for (const index of [at(5, 0), at(5, 1), at(5, 2), at(5, 3), at(4, 3), at(3, 3), at(2, 3)]) board[index] = 1;
    expect(winningLine(board, at(5, 3))).toEqual(
      [at(2, 3), at(3, 3), at(4, 3), at(5, 0), at(5, 1), at(5, 2), at(5, 3)],
    );
    expect(winningLine(board, at(0, 0))).toEqual([]);
  });

  it('ends the game: no move after a win', () => {
    const won = game([4, 5, 4, 5, 4, 5, 4]);
    expect(isOver(won)).toBe(true);
    expect(play(won, 0)).toBeNull();
    expect(openColumns(won)).toEqual([]);
  });
});

describe('draw', () => {
  it('calls a full board with no line a draw', () => {
    const state = game(DRAWN);
    expect(state.moves).toHaveLength(CELLS);
    expect(state.winner).toBeNull();
    expect(state.draw).toBe(true);
    expect(isOver(state)).toBe(true);
  });
});

describe('undo', () => {
  it('takes back the last move', () => {
    const state = undo(game([3, 2, 4]));
    expect(state.moves).toEqual([3, 2]);
    expect(state.turn).toBe(1);
  });

  it('reopens a won game', () => {
    const state = undo(game([4, 5, 4, 5, 4, 5, 4]));
    expect(state.winner).toBeNull();
    expect(state.line).toEqual([]);
  });

  it('leaves a new game as it is', () => {
    expect(undo(newGame()).moves).toEqual([]);
  });
});

describe('shared links', () => {
  it('round-trips a move list through the digits 1–7', () => {
    const moves = [3, 3, 2, 6, 0];
    expect(encodeMoves(moves)).toBe('44371');
    expect(decodeMoves('44371')?.moves).toEqual(moves);
  });

  it('reads an empty value as a new game and trims spaces', () => {
    expect(decodeMoves('')?.moves).toEqual([]);
    expect(decodeMoves(' 44 ')?.moves).toEqual([3, 3]);
  });

  it('rejects anything that is not a legal game', () => {
    expect(decodeMoves(null)).toBeNull();
    expect(decodeMoves('0')).toBeNull();
    expect(decodeMoves('8')).toBeNull();
    expect(decodeMoves('4a')).toBeNull();
    expect(decodeMoves('1111111')).toBeNull(); // seventh disc in a six-high column
    expect(decodeMoves('56565656')).toBeNull(); // a move after the win
    expect(decodeMoves('1'.repeat(CELLS + 1))).toBeNull();
  });

  it('replays a finished game from its link', () => {
    const state = decodeMoves(encodeMoves(DRAWN));
    expect(state?.draw).toBe(true);
  });
});

describe('computer opponent', () => {
  const fixed = () => 0;

  it('takes a winning move', () => {
    // Player 1 has three on the bottom row; it is player 1's turn.
    const state = game([0, 0, 1, 1, 2, 5]);
    for (const level of ['easy', 'medium', 'hard'] as const) {
      expect(chooseMove(state, level, fixed)).toBe(3);
    }
  });

  it('blocks the opponent’s winning move', () => {
    // Player 1 threatens column 3; player 2 to move must block.
    const state = game([0, 6, 1, 6, 2]);
    for (const level of ['easy', 'medium', 'hard'] as const) {
      expect(chooseMove(state, level, fixed)).toBe(3);
    }
  });

  it('opens in the centre on medium and hard', () => {
    expect(chooseMove(newGame(), 'medium', fixed)).toBe(3);
    expect(chooseMove(newGame(), 'hard', fixed)).toBe(3);
  });

  it('always returns a legal column, and -1 when there is none', () => {
    let state = game([3, 3, 3, 3, 3, 3]);
    expect(canPlay(state, chooseMove(state, 'hard', fixed))).toBe(true);
    state = game(DRAWN);
    expect(chooseMove(state, 'hard', fixed)).toBe(-1);
  });

  it('wins a whole game against a player who always picks the leftmost column', () => {
    let state = newGame();
    while (!isOver(state)) {
      const col = state.turn === 1 ? chooseMove(state, 'medium', fixed) : openColumns(state)[0];
      const next = play(state, col);
      if (!next) throw new Error('illegal move');
      state = next;
    }
    expect(state.winner).toBe(1);
  });

  it('makes every level stronger than the one below it', () => {
    // Every first column, each level taking both sides: 14 games.
    const points = (stronger: Level, weaker: Level): number => {
      const random = seeded(1);
      let won = 0;
      for (let first = 0; first < COLS; first++) {
        for (const side of [1, 2]) {
          let state = replay([first])!;
          while (!isOver(state)) {
            const level = state.turn === side ? stronger : weaker;
            state = play(state, chooseMove(state, level, random))!;
          }
          won += state.draw ? 0.5 : Number(state.winner === side);
        }
      }
      return won;
    };
    expect(points('medium', 'easy')).toBeGreaterThan(9);
    expect(points('hard', 'medium')).toBeGreaterThan(9);
  }, 20_000);
});
