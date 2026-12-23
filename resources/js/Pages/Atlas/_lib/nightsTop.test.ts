import { describe, expect, it } from 'vitest';
import { topRegions } from './nightsTop';
import type { NightsReading } from './nightsPlaces';

const reading = (mean: number | null): NightsReading => ({
  mean, max: mean, lit: mean == null ? null : [0.2, 0.2], valid: 10, coverage: 1, total: 10,
});

describe('brightest regions', () => {
  const names = new Map([['a', 'أ'], ['b', 'ب'], ['c', 'ج'], ['d', 'د']]);

  it('ranks governorates by mean brightness and drops missing readings', () => {
    const rows = topRegions(new Map([
      ['a', reading(0.4)],
      ['b', reading(null)],
      ['c', reading(1.2)],
      ['d', reading(0.8)],
    ]), names, 2);
    expect(rows.map((row) => row.slug)).toEqual(['c', 'd']);
    expect(rows[0].mean).toBe(1.2);
  });

  it('stays stable for ties', () => {
    const rows = topRegions(new Map([
      ['b', reading(1)],
      ['a', reading(1)],
    ]), names);
    expect(rows.map((row) => row.slug)).toEqual(['b', 'a']);
  });
});
