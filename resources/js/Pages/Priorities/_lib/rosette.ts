/**
 * A rosette of exactly 100 pieces, one for each point of the budget, in the
 * manner of Damascene inlay.
 *
 * Take 20 directions around a circle and add them up in runs: the point at
 * `level` steps from direction `index` is the sum of that many neighbouring
 * unit vectors. Four such points close a rhombus, all with the same side, and
 * each ring of 20 locks into the next. Five rings are drawn, so a petal is five
 * pieces and a step of five points fills one. The two innermost rings are left
 * out: they are slivers, and the space they leave holds the count.
 */
export const PETALS = 20;
export const PIECES_PER_PETAL = 5;
/** The drawing is a square of this many units. */
export const ROSETTE_SIZE = 200;

const FIRST_RING = 3;
const LAST_RING = FIRST_RING + PIECES_PER_PETAL - 1;
const TURN = (2 * Math.PI) / PETALS;
const CENTRE = ROSETTE_SIZE / 2;
const MARK_REACH = CENTRE * 0.7;

type Point = readonly [number, number];

export interface Piece {
  /** The rhombus. */
  path: string;
  /** Its half on the far side of the light, drawn over it to give the piece an edge. */
  shade: string;
  middle: Point;
  /** 0 for the ring next to the heart, 4 for the outer one. */
  ring: number;
}

function vertex(level: number, index: number): Point {
  let x = 0;
  let y = 0;
  for (let i = 0; i < level; i++) {
    const angle = (index + i) * TURN;
    x += Math.cos(angle);
    y += Math.sin(angle);
  }
  return [x, y];
}

const reach = Math.hypot(...vertex(LAST_RING + 1, 0));
const scale = (CENTRE - 1) / reach;

/** Turned so the first petal starts at twelve o'clock and the rest follow the clock. */
function place([x, y]: Point): Point {
  const turn = -Math.PI / 2 + TURN / 2;
  return [
    CENTRE + scale * (x * Math.cos(turn) - y * Math.sin(turn)),
    CENTRE + scale * (x * Math.sin(turn) + y * Math.cos(turn)),
  ];
}

const closed = (points: Point[]): string => `M${points.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join(' L')} Z`;

function piece(petal: number, ring: number): Piece {
  const level = FIRST_RING + ring;
  const index = petal - Math.ceil(level / 2);
  const inner = place(vertex(level - 1, index + 1));
  const left = place(vertex(level, index));
  const outer = place(vertex(level + 1, index));
  const right = place(vertex(level, index + 1));
  return {
    path: closed([inner, left, outer, right]),
    shade: closed([inner, outer, right]),
    middle: [(inner[0] + outer[0]) / 2, (inner[1] + outer[1]) / 2],
    ring,
  };
}

export const PIECES: readonly Piece[] = Array.from({ length: PETALS }, (_, petal) =>
  Array.from({ length: PIECES_PER_PETAL }, (_, ring) => piece(petal, ring)),
).flat();

/** Below this many points a file's mark would touch the one beside it. */
const MARK_NEEDS = 7;

const nearestTo = ([x, y]: Point, pieces: readonly Piece[]): Piece =>
  pieces.toSorted((a, b) => Math.hypot(a.middle[0] - x, a.middle[1] - y) - Math.hypot(b.middle[0] - x, b.middle[1] - y))[0];

/** Where each file's mark sits: half way round its pieces, or on the nearest of them when a neighbour's piece is there. */
export function markPlaces(points: ReadonlyArray<readonly [id: string, points: number]>): Array<{ id: string; x: number; y: number }> {
  let before = 0;
  return points.flatMap(([id, count]) => {
    const own = PIECES.slice(before, before + count);
    const angle = ((before + count / 2) / PIECES.length) * 2 * Math.PI;
    before += count;
    if (count < MARK_NEEDS) return [];
    const half: Point = [CENTRE + MARK_REACH * Math.sin(angle), CENTRE - MARK_REACH * Math.cos(angle)];
    const [x, y] = own.includes(nearestTo(half, PIECES)) ? half : nearestTo(half, own).middle;
    return [{ id, x, y }];
  });
}

/** Who owns each piece: every file takes as many neighbouring pieces as it has points. */
export function assignPieces(points: ReadonlyArray<readonly [id: string, points: number]>): Array<string | null> {
  const owners = points.flatMap(([id, count]) => Array<string>(count).fill(id));
  return PIECES.map((_, i) => owners[i] ?? null);
}
