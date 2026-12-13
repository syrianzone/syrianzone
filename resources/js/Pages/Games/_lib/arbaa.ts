// «الأربعة تربح»: four in a row on a 7 × 6 board. Pure rules, no React and no
// browser: the page keeps one `ArbaaState` and asks this module what a move does.
//
// The board is a flat array read row by row, top row first, so `row * COLS + col`
// is a cell. A disc falls to the lowest empty cell of its column. The whole game
// is also its move list (the columns played, in order), which is what a shared
// link carries: `?m=4453` replays to the same position on any device.

export const COLS = 7;
export const ROWS = 6;
export const CELLS = COLS * ROWS;

export type Player = 1 | 2;
export type Cell = 0 | Player;

export interface ArbaaState {
  board: readonly Cell[];
  /** Columns played so far (0-based), oldest first. */
  moves: readonly number[];
  /** Whose disc drops next. Meaningless once the game is over. */
  turn: Player;
  winner: Player | null;
  /** The cells of the winning line (four or more), empty while nobody has won. */
  line: readonly number[];
  /** The board filled with no line of four. */
  draw: boolean;
}

export function newGame(): ArbaaState {
  return {
    board: Array<Cell>(CELLS).fill(0),
    moves: [],
    turn: 1,
    winner: null,
    line: [],
    draw: false,
  };
}

export function isOver(state: ArbaaState): boolean {
  return state.winner !== null || state.draw;
}

export function other(player: Player): Player {
  return player === 1 ? 2 : 1;
}

/** The row a disc dropped in `col` would land on, or -1 when the column is full. */
export function landingRow(board: readonly Cell[], col: number): number {
  if (!Number.isInteger(col) || col < 0 || col >= COLS) return -1;
  for (let row = ROWS - 1; row >= 0; row--) {
    if (board[row * COLS + col] === 0) return row;
  }
  return -1;
}

export function canPlay(state: ArbaaState, col: number): boolean {
  return !isOver(state) && landingRow(state.board, col) !== -1;
}

/** Columns that still take a disc, left to right. */
export function openColumns(state: ArbaaState): number[] {
  if (isOver(state)) return [];
  const cols: number[] = [];
  for (let col = 0; col < COLS; col++) if (landingRow(state.board, col) !== -1) cols.push(col);
  return cols;
}

// The four directions a line can run; the opposite four are walked by negating.
const DIRECTIONS: readonly (readonly [number, number])[] = [
  [0, 1], // horizontal
  [1, 0], // vertical
  [1, 1], // diagonal ↘
  [1, -1], // diagonal ↙
];

/**
 * The line through `index` of the disc there, when it has four or more in a
 * row; otherwise empty. Only lines through the last disc can be new, so this is
 * all a move has to check.
 */
export function winningLine(board: readonly Cell[], index: number): number[] {
  const player = board[index];
  if (!player) return [];
  const row0 = Math.floor(index / COLS);
  const col0 = index % COLS;
  const found: number[] = [];

  for (const [dr, dc] of DIRECTIONS) {
    const line = [index];
    for (const sign of [1, -1]) {
      let r = row0 + dr * sign;
      let c = col0 + dc * sign;
      while (r >= 0 && r < ROWS && c >= 0 && c < COLS && board[r * COLS + c] === player) {
        line.push(r * COLS + c);
        r += dr * sign;
        c += dc * sign;
      }
    }
    if (line.length >= 4) found.push(...line);
  }

  // One disc can finish two lines at once; show every cell of both.
  return [...new Set(found)].sort((a, b) => a - b);
}

/** The state after the side to move drops a disc in `col`, or null when it cannot. */
export function play(state: ArbaaState, col: number): ArbaaState | null {
  if (isOver(state)) return null;
  const row = landingRow(state.board, col);
  if (row === -1) return null;

  const index = row * COLS + col;
  const board = state.board.slice();
  board[index] = state.turn;
  const moves = [...state.moves, col];
  const line = winningLine(board, index);
  const winner = line.length ? state.turn : null;

  return {
    board,
    moves,
    turn: other(state.turn),
    winner,
    line,
    draw: !winner && moves.length === CELLS,
  };
}

/** The game with its last move taken back. */
export function undo(state: ArbaaState): ArbaaState {
  return replay(state.moves.slice(0, -1)) ?? newGame();
}

/** Play `moves` from the start; null when any of them is illegal. */
export function replay(moves: readonly number[]): ArbaaState | null {
  let state = newGame();
  for (const col of moves) {
    const next = play(state, col);
    if (!next) return null;
    state = next;
  }
  return state;
}

// --- Shareable move list -------------------------------------------------
//
// A link carries the columns as the digits 1–7, numbered from the start of the
// row as the board draws it (right to left, the way the page reads), so the
// string is short enough to paste into a reply: `?m=4453`.

/** Columns (0-based) as the digit string a link carries. */
export function encodeMoves(moves: readonly number[]): string {
  return moves.map((col) => String(col + 1)).join('');
}

/**
 * The game a link's `m` value describes, or null when it is not a legal game.
 * Anything but the digits 1–7 makes it invalid, and so does a move after the
 * game ended or into a full column.
 */
export function decodeMoves(value: string | null | undefined): ArbaaState | null {
  if (value == null) return null;
  const text = value.trim();
  if (text.length > CELLS || !/^[1-7]*$/.test(text)) return null;
  return replay([...text].map((digit) => Number(digit) - 1));
}

// --- Computer opponent ---------------------------------------------------
//
// Negamax with alpha-beta pruning over the 7 columns, centre first. Leaves are
// scored by counting the windows of four that one side can still complete. The
// search is small enough to run on the main thread between two taps.

export type Level = 'easy' | 'medium' | 'hard';

const DEPTH: Record<Level, number> = { easy: 2, medium: 4, hard: 6 };
const WIN_SCORE = 1_000_000;
const CENTRE_ORDER = [3, 2, 4, 1, 5, 0, 6];

/** Every window of four cells on the board, computed once. */
const WINDOWS: readonly (readonly number[])[] = (() => {
  const windows: number[][] = [];
  for (let row = 0; row < ROWS; row++) {
    for (let col = 0; col < COLS; col++) {
      for (const [dr, dc] of DIRECTIONS) {
        const endRow = row + dr * 3;
        const endCol = col + dc * 3;
        if (endRow < 0 || endRow >= ROWS || endCol < 0 || endCol >= COLS) continue;
        windows.push([0, 1, 2, 3].map((k) => (row + dr * k) * COLS + (col + dc * k)));
      }
    }
  }
  return windows;
})();

/** How good the board looks for `player`, ignoring whose turn it is. */
export function evaluate(board: readonly Cell[], player: Player): number {
  const opponent = other(player);
  let score = 0;

  // Discs in the centre column take part in the most lines.
  for (let row = 0; row < ROWS; row++) {
    const cell = board[row * COLS + 3];
    if (cell === player) score += 3;
    else if (cell === opponent) score -= 3;
  }

  for (const window of WINDOWS) {
    let mine = 0;
    let theirs = 0;
    for (const index of window) {
      if (board[index] === player) mine++;
      else if (board[index] === opponent) theirs++;
    }
    if (mine && theirs) continue;
    if (mine === 3) score += 5;
    else if (mine === 2) score += 2;
    else if (theirs === 3) score -= 6;
    else if (theirs === 2) score -= 2;
  }
  return score;
}

function negamax(state: ArbaaState, depth: number, alpha: number, beta: number): number {
  // The side that just moved won: bad for the side to move, worse the sooner.
  if (state.winner) return -(WIN_SCORE + depth);
  if (state.draw) return 0;
  if (depth === 0) return evaluate(state.board, state.turn);

  let best = -Infinity;
  for (const col of CENTRE_ORDER) {
    const next = play(state, col);
    if (!next) continue;
    const score = -negamax(next, depth - 1, -beta, -alpha);
    if (score > best) best = score;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

/**
 * The column the computer plays for the side to move. `random` breaks ties
 * between equally good columns (and, on easy, sometimes picks any safe column),
 * so tests can pass a fixed source.
 */
export function chooseMove(state: ArbaaState, level: Level, random: () => number = Math.random): number {
  const cols = openColumns(state);
  if (cols.length === 0) return -1;

  // Always take a win, and always block one, whatever the level.
  for (const col of cols) if (play(state, col)?.winner) return col;
  const theirs = { ...state, turn: other(state.turn) };
  for (const col of cols) if (play(theirs, col)?.winner) return col;

  if (level === 'easy' && random() < 0.35) {
    return cols[Math.floor(random() * cols.length)];
  }

  const depth = DEPTH[level];
  let bestScore = -Infinity;
  let best: number[] = [];
  for (const col of CENTRE_ORDER) {
    const next = play(state, col);
    if (!next) continue;
    const score = -negamax(next, depth - 1, -Infinity, Infinity);
    if (score > bestScore) {
      bestScore = score;
      best = [col];
    } else if (score === bestScore) {
      best.push(col);
    }
  }
  return best[Math.floor(random() * best.length)] ?? cols[0];
}
