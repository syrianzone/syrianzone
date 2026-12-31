// 2048 rules, kept free of React so the board component only owns animation
// and storage. The board is a flat list of tiles rather than a 4x4 matrix:
// every tile carries a stable id, which is what lets React animate a slide
// (same DOM node, changed transform) instead of snapping values around.

import type { Level } from './levels';

export const TARGET = 2048;

/** What a game is played in: how many places a side has, and the place of a stone that nothing moves. */
export interface Tray {
  size: number;
  stone: number | null;
}

/**
 * A simple player, measured over 400 games of each, makes 512 in half of the
 * games as they always were, in all of them with five places a side, and in one
 * of five with a stone in the corner. Somebody who thinks ahead still makes 2048
 * with the stone, about once where it takes three games without it.
 */
export const TRAYS: Record<Level, Tray> = {
  easy: { size: 5, stone: null },
  medium: { size: 4, stone: null },
  hard: { size: 4, stone: 0 },
};

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface Tile {
  id: number;
  value: number;
  row: number;
  col: number;
  /** Spawned by the last move — replays the appear animation. */
  fresh: boolean;
  /** Absorbed a follower by the last move — replays the pop on landing. */
  merged: boolean;
  /** Relocated by the last move. A merge that did not travel pops at once. */
  moved: boolean;
  /**
   * How many followers this tile has absorbed. A tile that merges on two runs
   * in a row keeps its id and its `merged` flag, so the UI keys the tile's face
   * on this counter to force the pop to replay.
   */
  merges: number;
}

/** A tile eaten by a merge. The UI slides it into its killer, then fades it. */
export interface AbsorbedTile {
  id: number;
  value: number;
  /** Cell it started in. */
  row: number;
  col: number;
  /** Cell the surviving tile ended in. */
  targetRow: number;
  targetCol: number;
}

interface MoveResult {
  tiles: Tile[];
  absorbed: AbsorbedTile[];
  moved: boolean;
  gained: number;
}

export function emptyBoard(): Tile[] {
  return [];
}

/** The runs of places the tiles travel along, each from the edge they travel toward. A stone ends one and begins the next. */
function runsOf(dir: Direction, { size, stone }: Tray): number[][] {
  return Array.from({ length: size }, (_, i) => {
    const runs: number[][] = [[]];
    for (let k = 0; k < size; k++) {
      const along = dir === 'left' || dir === 'up' ? k : size - 1 - k;
      const cell = dir === 'left' || dir === 'right' ? i * size + along : along * size + i;
      if (cell === stone) runs.push([]);
      else runs[runs.length - 1].push(cell);
    }
    return runs;
  }).flat();
}

/** How many tiles a tray holds. */
const roomIn = ({ size, stone }: Tray): number => size * size - (stone === null ? 0 : 1);

/** Append a 2 (90%) or a 4 (10%) to a random empty cell. No-op when full. */
export function spawn(board: Tile[], nextId: () => number, random: () => number = Math.random, tray: Tray = TRAYS.medium): Tile[] {
  const { size, stone } = tray;
  const taken = new Set(board.map((t) => t.row * size + t.col));
  const free = Array.from({ length: size * size }, (_, cell) => cell).filter((cell) => cell !== stone && !taken.has(cell));
  if (free.length === 0) return board;
  const cell = free[Math.floor(random() * free.length)];
  return [
    ...board,
    {
      id: nextId(),
      value: random() < 0.9 ? 2 : 4,
      row: Math.floor(cell / size),
      col: cell % size,
      fresh: true,
      merged: false,
      moved: false,
      merges: 0,
    },
  ];
}

/** A fresh game: two starting tiles, as in the original. */
export function newBoard(nextId: () => number, random: () => number = Math.random, tray: Tray = TRAYS.medium): Tile[] {
  return spawn(spawn([], nextId, random, tray), nextId, random, tray);
}

/** Slide and merge every line. A tile may merge at most once per move. */
export function move(board: Tile[], dir: Direction, tray: Tray = TRAYS.medium): MoveResult {
  const { size } = tray;
  const next: Tile[] = [];
  // Followers that got eaten, paired with the id of the tile that ate them.
  const eaten: Array<{ tile: Tile; by: number }> = [];
  let moved = false;
  let gained = 0;

  for (const cells of runsOf(dir, tray)) {
    const line = cells
      .map((cell) => board.find((t) => t.row * size + t.col === cell))
      .filter((t): t is Tile => t !== undefined);

    const packed: Tile[] = [];
    for (let k = 0; k < line.length; k++) {
      const cur = line[k];
      const follower = line[k + 1];
      if (follower && follower.value === cur.value) {
        packed.push({
          ...cur,
          value: cur.value * 2,
          fresh: false,
          merged: true,
          merges: cur.merges + 1,
        });
        eaten.push({ tile: follower, by: cur.id });
        gained += cur.value * 2;
        k++;
        moved = true;
      } else {
        packed.push({ ...cur, fresh: false, merged: false });
      }
    }

    packed.forEach((tile, k) => {
      const cell = cells[k];
      const row = Math.floor(cell / size);
      const col = cell % size;
      const travelled = row !== tile.row || col !== tile.col;
      if (travelled) moved = true;
      next.push({ ...tile, row, col, moved: travelled });
    });
  }

  return {
    tiles: next,
    absorbed: eaten.flatMap(({ tile, by }) => {
      const target = next.find((t) => t.id === by);
      if (!target) return [];
      return [{
        id: tile.id,
        value: tile.value,
        row: tile.row,
        col: tile.col,
        targetRow: target.row,
        targetCol: target.col,
      }];
    }),
    moved,
    gained,
  };
}

/** A board is stuck only when it is full and no two neighbours match. */
export function canMove(board: Tile[], tray: Tray = TRAYS.medium): boolean {
  if (board.length < roomIn(tray)) return true;
  return board.some((t) => {
    const right = board.find((x) => x.row === t.row && x.col === t.col + 1);
    const below = board.find((x) => x.row === t.row + 1 && x.col === t.col);
    return (right && right.value === t.value) || (below && below.value === t.value);
  });
}

export function highestTile(board: Tile[]): number {
  return board.reduce((max, t) => Math.max(max, t.value), 0);
}

/** A saved board: one `[value, row, col]` triple per tile. */
export type BoardSnapshot = Array<[number, number, number]>;

export function snapshot(board: Tile[]): BoardSnapshot {
  return board.map((t) => [t.value, t.row, t.col]);
}

const isPowerOfTwo = (n: number) => Number.isInteger(n) && n >= 2 && (n & (n - 1)) === 0;

/**
 * Rebuild a board from a snapshot read back from storage, or null when the
 * data is not a legal board (hand-edited, truncated, or from an older shape).
 * Restored tiles carry no animation flags, so a reload does not replay a move.
 */
export function restore(data: unknown, nextId: () => number, tray: Tray = TRAYS.medium): Tile[] | null {
  const { size, stone } = tray;
  if (!Array.isArray(data) || data.length === 0 || data.length > roomIn(tray)) return null;
  const seen = new Set<number>();
  const tiles: Tile[] = [];
  for (const entry of data) {
    if (!Array.isArray(entry) || entry.length !== 3) return null;
    const [value, row, col] = entry as unknown[];
    if (typeof value !== 'number' || !isPowerOfTwo(value)) return null;
    if (!Number.isInteger(row) || !Number.isInteger(col)) return null;
    const r = row as number;
    const c = col as number;
    const cell = r * size + c;
    if (r < 0 || r >= size || c < 0 || c >= size || cell === stone || seen.has(cell)) return null;
    seen.add(cell);
    tiles.push({ id: nextId(), value, row: r, col: c, fresh: false, merged: false, moved: false, merges: 0 });
  }
  return tiles;
}
