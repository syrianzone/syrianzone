import { describe, expect, it } from 'vitest';
import { chartPoints } from './HistoryChart';

describe('the rounds chart', () => {
  it('runs from the oldest round on the right to the newest on the left, low values at the bottom', () => {
    const [oldest, , newest] = chartPoints([10, 15, 20]);
    expect(oldest.x).toBeGreaterThan(newest.x);
    expect(oldest.y).toBeGreaterThan(newest.y);
  });

  it('draws a flat series across the middle of its range without dividing by zero', () => {
    const points = chartPoints([5, 5]);
    expect(points.every((point) => Number.isFinite(point.y))).toBe(true);
    expect(points[0].y).toBe(points[1].y);
  });
});
