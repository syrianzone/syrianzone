import { HALF_WIDTH, RADIUS as R } from './tiles';

type Corner = readonly [number, number];

export const points = (corners: readonly Corner[]): string => corners.map((corner) => corner.map((n) => n.toFixed(2)).join()).join(' ');

/** The corners of a hexagon around 0,0, from the top one round to the right. */
const hexagon = (radius: number): Corner[] => {
    const half = (HALF_WIDTH / R) * radius;
    return [[0, -radius], [half, -radius / 2], [half, radius / 2], [0, radius], [-half, radius / 2], [-half, -radius / 2]];
};

/** A seat, and the window in it that cuts the photo: the seat's colour stays an even frame around the face. */
export const SEAT = hexagon(R);
export const WINDOW = hexagon(R * 0.88);

/** Head and shoulders, as path data. */
export const FIGURE = `M${-R * 0.24} ${-R * 0.24}a${R * 0.24} ${R * 0.245} 0 1 0 ${R * 0.48} 0a${R * 0.24} ${R * 0.245} 0 1 0 ${-R * 0.48} 0Z`
    + `M${-R * 0.45} ${R * 0.6}C${-R * 0.45} ${R * 0.12} ${R * 0.45} ${R * 0.12} ${R * 0.45} ${R * 0.6}L0 ${R * 0.86}Z`;

const SIZE = 2.08 * R;
/** Where a photo goes: a square cut-out with the head in the middle, its top 7% below the edge. */
export const PHOTO = { x: -SIZE / 2, y: -0.79 * R - 0.07 * SIZE, size: SIZE };
