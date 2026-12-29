// The tray of «صينية الحلو»: eight by eight, and the pieces that go on it. Pure
// rules, no React. A cell holds the kind of sweet on it, or null. What has to be
// looked through quickly (does it fit, is a line full) works on `Bits`, the same
// tray as two numbers of 32 cells.

export const SIDE = 8;
export const CELLS = SIDE * SIDE;

/** Which sweet, or which colour of block: an index into the game's pictures. */
export type Kind = number;
export type Tray = readonly (Kind | null)[];

export interface Shape {
  /** Its cells as [row, column], from its own top left corner. */
  cells: readonly (readonly [number, number])[];
  rows: number;
  cols: number;
}

const shape = (...rows: string[]): Shape => ({
  cells: rows.flatMap((row, r) => [...row].flatMap((cell, c) => (cell === '#' ? [[r, c] as const] : []))),
  rows: rows.length,
  cols: rows[0].length,
});

/** Every piece there is. A saved game names them by their place here: add new ones at the end. */
export const SHAPES: readonly Shape[] = [
  shape('#'),
  shape('##'),
  shape('#', '#'),
  shape('###'),
  shape('#', '#', '#'),
  shape('####'),
  shape('#', '#', '#', '#'),
  shape('#####'),
  shape('#', '#', '#', '#', '#'),
  shape('##', '##'),
  shape('###', '###'),
  shape('##', '##', '##'),
  shape('###', '###', '###'),
  // Corners of three.
  shape('##', '#.'),
  shape('##', '.#'),
  shape('#.', '##'),
  shape('.#', '##'),
  // Hooks of four.
  shape('#.', '#.', '##'),
  shape('.#', '.#', '##'),
  shape('##', '#.', '#.'),
  shape('##', '.#', '.#'),
  shape('###', '#..'),
  shape('###', '..#'),
  shape('#..', '###'),
  shape('..#', '###'),
  // Four with a step, and four with a bump.
  shape('.##', '##.'),
  shape('##.', '.##'),
  shape('#.', '##', '.#'),
  shape('.#', '##', '#.'),
  shape('###', '.#.'),
  shape('.#.', '###'),
  shape('#.', '##', '#.'),
  shape('.#', '##', '.#'),
  // Corners of five.
  shape('###', '#..', '#..'),
  shape('###', '..#', '..#'),
  shape('#..', '#..', '###'),
  shape('..#', '..#', '###'),
];

/** A piece on the shelf: its shape by number, and what it is made of. */
export interface Piece {
  shape: number;
  kind: Kind;
}

export interface Bits {
  low: number;
  high: number;
}

const bitsOf = (cells: Iterable<number>): Bits => {
  let [low, high] = [0, 0];
  for (const cell of cells) {
    if (cell < 32) low |= 1 << cell;
    else high |= 1 << (cell - 32);
  }
  return { low, high };
};

export interface Spot extends Bits {
  /** The cell under the shape's top left corner. */
  at: number;
}

/** Every place on an empty tray a shape can stand on. */
export const SPOTS: readonly (readonly Spot[])[] = SHAPES.map(({ cells, rows, cols }) =>
  Array.from({ length: (SIDE - rows + 1) * (SIDE - cols + 1) }, (_, i) => {
    const across = SIDE - cols + 1;
    const [row, col] = [Math.floor(i / across), i % across];
    return { at: row * SIDE + col, ...bitsOf(cells.map(([r, c]) => (row + r) * SIDE + col + c)) };
  }),
);

/** The cells of every line: eight rows, then eight columns. */
export const LINES: readonly (readonly number[])[] = [
  ...Array.from({ length: SIDE }, (_, row) => Array.from({ length: SIDE }, (_, col) => row * SIDE + col)),
  ...Array.from({ length: SIDE }, (_, col) => Array.from({ length: SIDE }, (_, row) => row * SIDE + col)),
];
const LINE_BITS = LINES.map(bitsOf);

export const emptyTray = (): Tray => Array.from({ length: CELLS }, () => null);

export const trayBits = (tray: Tray): Bits => bitsOf(tray.flatMap((kind, cell) => (kind === null ? [] : [cell])));

const isFree = (on: Bits, spot: Bits): boolean => (on.low & spot.low) === 0 && (on.high & spot.high) === 0;

/** The places a shape fits on this tray. */
export const spotsFor = (on: Bits, shapeNo: number): Spot[] => SPOTS[shapeNo].filter((spot) => isFree(on, spot));

/** The cells a shape covers with its corner on `at`, or null when it does not lie on the tray. */
export function covered(shapeNo: number, at: number): number[] | null {
  const { cells, rows, cols } = SHAPES[shapeNo];
  const [row, col] = [Math.floor(at / SIDE), at % SIDE];
  if (at < 0 || row + rows > SIDE || col + cols > SIDE) return null;
  return cells.map(([r, c]) => (row + r) * SIDE + col + c);
}

export function fits(tray: Tray, shapeNo: number, at: number): boolean {
  const cells = covered(shapeNo, at);
  return cells !== null && cells.every((cell) => tray[cell] === null);
}

/** The lines that are full, by number. */
export const fullLines = (tray: Tray): number[] => LINES.flatMap((cells, line) => (cells.every((cell) => tray[cell] !== null) ? [line] : []));

/** A shape put down and every full line taken off, with how many there were. */
export function dropBits(on: Bits, spot: Bits): Bits & { lines: number } {
  const [low, high] = [on.low | spot.low, on.high | spot.high];
  let [gone, goneHigh, lines] = [0, 0, 0];
  for (const line of LINE_BITS) {
    if ((low & line.low) !== line.low || (high & line.high) !== line.high) continue;
    gone |= line.low;
    goneHigh |= line.high;
    lines += 1;
  }
  return { low: low & ~gone, high: high & ~goneHigh, lines };
}
