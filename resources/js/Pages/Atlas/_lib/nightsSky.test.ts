import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import overview from '../../../../data/atlas-nights.json';
import settings from '../../../../data/atlas-nights-sky-settings.json';
import { project } from './geometry';
import {
  compassAr, decodeSky, isSkyLink, NIGHTS_SKY, parseSkyPoint, SKY_CLASSES, skyBands, skyCellAt, skyCellCentre, skyRatio, skyReading, skyStep, skyUrl,
} from './nightsSky';

const packed = readFileSync(`public${NIGHTS_SKY.asset}`);
const planes = decodeSky(new Uint8Array(packed));

function at(lat: number, lng: number) {
  const point = project(lng, lat);
  const offset = skyCellAt(planes, point.x, point.y);
  if (offset === undefined) throw new Error('Expected a cell inside Syria.');
  return skyReading(planes, offset, { lat, lng });
}

describe('the published dark-sky estimate', () => {
  it('matches its manifest and the overview it was built on', () => {
    expect(createHash('sha256').update(packed).digest('hex')).toBe(NIGHTS_SKY.sha256);
    expect(NIGHTS_SKY.overview_sha256).toBe(overview.grid.packed_sha256);
    expect([NIGHTS_SKY.cols, NIGHTS_SKY.rows]).toEqual([overview.grid.cols, overview.grid.rows]);
    const counts = SKY_CLASSES.map((_, index) => planes.classes.filter((value) => value === index).length);
    expect(counts).toEqual(NIGHTS_SKY.class_counts);
    expect(counts.reduce((a, b) => a + b)).toBe(NIGHTS_SKY.inside_cells);
  });

  it('classes every cell by the ratio it stores, within one code', () => {
    const cuts = [...settings.classes.map(({ min }) => min), Infinity];
    planes.classes.forEach((category, offset) => {
      if (category === 255) return;
      const code = planes.ratio[offset];
      expect(skyRatio(code + 1) >= cuts[category] && skyRatio(code - 1) < cuts[category + 1]).toBe(true);
    });
  });

  it('separates city, town and desert skies', () => {
    expect(at(33.513, 36.29)).toMatchObject({ category: 'sky-city', source: { name: 'دمشق' } });
    expect(at(34.55, 38.27)).toMatchObject({ category: 'sky-fair', source: { name: 'تدمر' } });
    expect(at(33.6, 38.6)).toMatchObject({ category: 'sky-pristine', source: undefined });
  });

  it('counts lights from across the border', () => {
    expect(at(36.12, 36.45).source?.name).toBe('أنطاكيا');
  });

  it('points at a strong source it cannot name', () => {
    const { source } = at(34.95, 41.06);
    expect(source?.name).toBeUndefined();
    expect(source?.km).toBeGreaterThan(15);
    expect(compassAr(source!.bearing)).toBe('غربًا');
    const codes = NIGHTS_SKY.city_count + NIGHTS_SKY.unnamed_sources.length;
    expect(settings.cities).toHaveLength(NIGHTS_SKY.city_count);
    expect(planes.source.every((code) => code === 255 || code < codes)).toBe(true);
  });

  it('gives a border town the nearest cell, and nothing far abroad', () => {
    expect(at(36.891, 38.354).source?.name).toBe('عين العرب');
    const beirut = project(35.495, 33.889);
    expect(skyCellAt(planes, beirut.x, beirut.y)).toBeUndefined();
  });

  it('draws bands that agree with the class at each cell centre', () => {
    const { bands, cols } = skyBands(planes);
    let differs = 0;
    let inside = 0;
    planes.classes.forEach((category, offset) => {
      if (category === 255) return;
      const x = (offset % NIGHTS_SKY.cols) * 4 + 2;
      const y = Math.floor(offset / NIGHTS_SKY.cols) * 4 + 2;
      inside += 1;
      expect(Math.abs(bands[y * cols + x] - category)).toBeLessThanOrEqual(1);
      if (bands[y * cols + x] !== category) differs += 1;
    });
    // Only cells whose ratio sits on a limit may land on its other side.
    expect(differs / inside).toBeLessThan(0.02);
  });
});

describe('choosing a spot', () => {
  it('steps between cells and stays put at the edge', () => {
    const { offset } = at(34.55, 38.27);
    expect(skyStep(planes, offset, 1, 0)).toBe(offset + 1);
    expect(skyStep(planes, offset, 0, -1)).toBe(offset - NIGHTS_SKY.cols);
    let edge = offset;
    for (let i = 0; i < NIGHTS_SKY.cols; i += 1) edge = skyStep(planes, edge, 1, 0);
    expect(skyStep(planes, edge, 1, 0)).toBe(edge);
  });

  it('round-trips a cell centre through the drawing', () => {
    const { offset } = at(35.42, 36.4);
    const centre = skyCellCentre(offset);
    const point = project(centre.lng, centre.lat);
    expect(skyCellAt(planes, point.x, point.y)).toBe(offset);
  });

  it('names the eight directions', () => {
    expect([0, 90, 225, 359].map(compassAr)).toEqual(['شمالًا', 'شرقًا', 'باتجاه الجنوب الغربي', 'شمالًا']);
  });
});

describe('dark-sky links', () => {
  it('opens the lights views only for links that name one', () => {
    expect(['', 'gov=aleppo', 'at=34.55,38.27', 'ref=x'].map((query) => isSkyLink(new URLSearchParams(query)))).toEqual([true, true, true, true]);
    expect(['month=2012-10', 'series=vnp46a3', 'view=recurrence', 'base=2012-10'].map((query) => isSkyLink(new URLSearchParams(query)))).toEqual([false, false, false, false]);
  });

  it('keeps foreign parameters and drops the lights ones', () => {
    expect(skyUrl('https://syrian.zone/atlas/nights?ref=x&month=2026-10&view=single#top', { gov: 'homs', point: { lat: 34.553, lng: 38.271 } }))
      .toBe('https://syrian.zone/atlas/nights?ref=x&gov=homs&at=34.55,38.27#top');
    expect(skyUrl('https://syrian.zone/atlas/nights?gov=homs&at=34.55,38.27', {})).toBe('https://syrian.zone/atlas/nights');
  });

  it('reads a point and refuses anything else', () => {
    expect(parseSkyPoint('34.55,38.27')).toEqual({ lat: 34.55, lng: 38.27 });
    expect([null, '', '34.55', 'a,b', '34.55,38.27,1'].map(parseSkyPoint)).toEqual([undefined, undefined, undefined, undefined, undefined]);
  });
});
