import { describe, expect, it } from 'vitest';
import { TRAYS, canMove, highestTile, move, newBoard, restore, snapshot, spawn, type Tile, type Tray } from './engine2048';
import { seeded } from './solitaire';

/** Build a board from rows of values (0 = empty), with sequential ids. */
function board(rows: number[][]): Tile[] {
  let id = 1;
  const tiles: Tile[] = [];
  rows.forEach((row, r) =>
    row.forEach((value, c) => {
      if (value) tiles.push({ id: id++, value, row: r, col: c, fresh: false, merged: false, moved: false, merges: 0 });
    }),
  );
  return tiles;
}

/** The board back as rows of values, for readable assertions. */
function rows(tiles: Tile[]): number[][] {
  const out = Array.from({ length: 4 }, () => [0, 0, 0, 0]);
  for (const t of tiles) out[t.row][t.col] = t.value;
  return out;
}

const counter = () => {
  let n = 100;
  return () => n++;
};

describe('move', () => {
  it('slides and merges each pair once, towards the edge', () => {
    const result = move(board([[2, 2, 2, 2], [4, 0, 4, 8], [0, 0, 0, 2], [2, 4, 8, 16]]), 'left');
    expect(rows(result.tiles)).toEqual([[4, 4, 0, 0], [8, 8, 0, 0], [2, 0, 0, 0], [2, 4, 8, 16]]);
    expect(result.gained).toBe(16);
    expect(result.moved).toBe(true);
    expect(result.absorbed).toHaveLength(3);
  });

  it('merges the pair nearest the edge first', () => {
    expect(rows(move(board([[2, 2, 2, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), 'right').tiles)[0]).toEqual([0, 0, 2, 4]);
  });

  it('works on columns', () => {
    const result = move(board([[2, 0, 0, 0], [2, 0, 0, 0], [4, 0, 0, 0], [4, 0, 0, 0]]), 'down');
    expect(rows(result.tiles).map((r) => r[0])).toEqual([0, 0, 4, 8]);
  });

  it('reports a move that changes nothing', () => {
    const result = move(board([[2, 4, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), 'left');
    expect(result.moved).toBe(false);
    expect(result.gained).toBe(0);
  });

  it('sends each eaten tile to the cell its survivor ends in', () => {
    const result = move(board([[0, 2, 0, 2], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), 'left');
    expect(result.absorbed).toEqual([expect.objectContaining({ row: 0, col: 3, targetRow: 0, targetCol: 0 })]);
    expect(result.tiles[0]).toMatchObject({ value: 4, merged: true, moved: true, merges: 1 });
  });
});

describe('spawn and game over', () => {
  it('fills an empty cell with a 2 or a 4', () => {
    const next = spawn(board([[2, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]]), counter(), () => 0);
    expect(next).toHaveLength(2);
    expect(next[1]).toMatchObject({ row: 0, col: 1, value: 2, fresh: true });
  });

  it('starts with two tiles', () => {
    expect(newBoard(counter())).toHaveLength(2);
  });

  it('is stuck only when full with no matching neighbours', () => {
    expect(canMove(board([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 2]]))).toBe(false);
    expect(canMove(board([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 4]]))).toBe(true);
    expect(canMove(board([[2, 4, 2, 4], [4, 2, 4, 2], [2, 4, 2, 4], [4, 2, 4, 0]]))).toBe(true);
  });
});

describe('the trays of the levels', () => {
  const wall = board([[0, 2, 0, 2], [4, 0, 0, 0], [0, 0, 0, 0], [4, 0, 0, 0]]);

  it('stops what slides at the stone, which stays empty', () => {
    expect(rows(move(wall, 'left', TRAYS.hard).tiles)[0]).toEqual([0, 4, 0, 0]);
    expect(rows(move(wall, 'up', TRAYS.hard).tiles).map((r) => r[0])).toEqual([0, 8, 0, 0]);
    expect(rows(move(wall, 'left').tiles)[0]).toEqual([4, 0, 0, 0]);
    const full = spawn(board([[0, 2, 4, 8], [2, 4, 8, 2], [4, 8, 2, 4], [8, 2, 4, 8]]), counter(), Math.random, TRAYS.hard);
    expect(full).toHaveLength(15);
    expect(canMove(full, TRAYS.hard)).toBe(false);
    expect(canMove(full)).toBe(true);
  });

  it('slides over five places on the wide tray, and pours into all of them', () => {
    const far = move(board([[2, 0, 0, 0, 2]]), 'right', TRAYS.easy);
    expect(far.tiles).toEqual([expect.objectContaining({ value: 4, row: 0, col: 4 })]);
    let tiles: Tile[] = [];
    const nextId = counter();
    for (let i = 0; i < 40; i++) tiles = spawn(tiles, nextId, Math.random, TRAYS.easy);
    expect(tiles).toHaveLength(25);
  });

  it('are each harder than the one before, for somebody who always pushes to the same corner', () => {
    const reached = (tray: Tray): number => {
      const random = seeded(3);
      let sum = 0;
      for (let game = 0; game < 25; game++) {
        const nextId = counter();
        let tiles = newBoard(nextId, random, tray);
        while (canMove(tiles, tray)) {
          const next = (['down', 'right', 'left', 'up'] as const).map((dir) => move(tiles, dir, tray)).find(({ moved }) => moved);
          if (!next) break;
          tiles = spawn(next.tiles, nextId, random, tray);
        }
        sum += Math.log2(highestTile(tiles));
      }
      return sum / 25;
    };
    const [easy, medium, hard] = [reached(TRAYS.easy), reached(TRAYS.medium), reached(TRAYS.hard)];
    expect(easy).toBeGreaterThan(medium + 1);
    expect(medium).toBeGreaterThan(hard);
  });
});

describe('snapshot and restore', () => {
  it('round-trips a board without animation flags', () => {
    const original = board([[2, 0, 0, 4], [0, 8, 0, 0], [0, 0, 0, 0], [2048, 0, 0, 2]]);
    const restored = restore(JSON.parse(JSON.stringify(snapshot(original))), counter());
    expect(restored && rows(restored)).toEqual(rows(original));
    expect(restored?.every((t) => !t.fresh && !t.merged && !t.moved)).toBe(true);
  });

  it('rejects anything that is not a legal board', () => {
    const id = counter();
    expect(restore(null, id)).toBeNull();
    expect(restore([], id)).toBeNull();
    expect(restore([[3, 0, 0]], id)).toBeNull();
    expect(restore([[2, 4, 0]], id)).toBeNull();
    expect(restore([[2, 0, 0], [4, 0, 0]], id)).toBeNull();
    expect(restore([['2', 0, 0]], id)).toBeNull();
  });
});
