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

/** What each side plays with, and what it is called when two friends share the device. */
export const SWEET_NAME: Record<Player, string> = { 1: 'البرازق', 2: 'الغريبة' };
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
// scored by the windows of four that one side can still complete, and by the
// row a line of three waits for. The search is small enough to run on the main
// thread between two taps.

export type Level = 'easy' | 'medium' | 'hard';

const DEPTH: Record<Level, number> = { easy: 2, medium: 4, hard: 8 };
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

/** The windows each cell takes part in: all the search has to look at after a move. */
const WINDOWS_THROUGH = Array.from({ length: CELLS }, (_, cell) =>
  WINDOWS.filter((window) => window.includes(cell)),
);

/**
 * What a line one disc short is worth. The square it waits for fills late, when
 * the players are forced into it: the first player gets the odd rows counted
 * from the bottom, the second the even ones.
 */
function waitingThree(empty: number, owner: Player): number {
  const height = ROWS - Math.floor(empty / COLS);
  return height % 2 === (owner === 1 ? 1 : 0) ? 20 : 6;
}

// Four cells add up to a number that says whose they are: 2 or 3 is the first
// player's alone, 10 or 15 the second's; anything else is mixed or too early.
const CELL_WEIGHT = [0, 1, 5] as const;

/** How good the board looks for `player`, ignoring whose turn it is. */
export function evaluate(board: readonly Cell[], player: Player): number {
  let score = 0; // for the first player

  // Discs in the centre column take part in the most lines.
  for (let row = 0; row < ROWS; row++) {
    const cell = board[row * COLS + 3];
    if (cell) score += cell === 1 ? 3 : -3;
  }

  for (let i = 0; i < WINDOWS.length; i++) {
    const window = WINDOWS[i];
    const sum =
      CELL_WEIGHT[board[window[0]]] +
      CELL_WEIGHT[board[window[1]]] +
      CELL_WEIGHT[board[window[2]]] +
      CELL_WEIGHT[board[window[3]]];
    if (sum === 2) score += 2;
    else if (sum === 10) score -= 2;
    else if (sum === 3) score += waitingThree(window.find((cell) => board[cell] === 0)!, 1);
    else if (sum === 15) score -= waitingThree(window.find((cell) => board[cell] === 0)!, 2);
  }
  return player === 1 ? score : -score;
}

/**
 * How well `player`, to move, comes out of the next `depth` moves. Plays and
 * takes back on the one board it is given, which it leaves as it found it.
 */
function negamax(board: Cell[], player: Player, depth: number, alpha: number, beta: number): number {
  if (!board.includes(0)) return 0;
  if (depth === 0) return evaluate(board, player);

  let best = -Infinity;
  for (const col of CENTRE_ORDER) {
    const row = landingRow(board, col);
    if (row === -1) continue;
    const index = row * COLS + col;
    board[index] = player;
    // A win is worth more the sooner it comes.
    const won = WINDOWS_THROUGH[index].some((window) => window.every((cell) => board[cell] === player));
    const score = won
      ? WIN_SCORE + depth
      : -negamax(board, other(player), depth - 1, -beta, -Math.max(alpha, best));
    board[index] = 0;
    if (score > best) best = score;
    if (best >= beta) break;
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

  const board = state.board.slice();
  let bestScore = -Infinity;
  let best: number[] = [];
  for (const col of CENTRE_ORDER) {
    const row = landingRow(board, col);
    if (row === -1) continue;
    const index = row * COLS + col;
    board[index] = state.turn;
    // Only a column at least as good as the best so far needs its exact score.
    const score = -negamax(board, other(state.turn), DEPTH[level] - 1, -Infinity, 1 - bestScore);
    board[index] = 0;
    if (score > bestScore) {
      bestScore = score;
      best = [col];
    } else if (score === bestScore) {
      best.push(col);
    }
  }
  return best[Math.floor(random() * best.length)] ?? cols[0];
}
