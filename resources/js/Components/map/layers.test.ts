import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type maplibregl from 'maplibre-gl';
import { describe, expect, it } from 'vitest';
import { firstSymbolLayerId } from './layers';

type StyleLayer = { id: string; type: string };

function mockMap(layers: StyleLayer[]): maplibregl.Map {
  return {
    getStyle: () => ({ layers }),
  } as unknown as maplibregl.Map;
}

describe('firstSymbolLayerId', () => {
  it('places overlays above all roads, bridges, and buildings in both shipped basemaps', () => {
    for (const stylePath of [
      'public/styles/styles/light-vector.json',
      'public/styles/styles/dark-matter-vector.json',
    ]) {
      const style = JSON.parse(readFileSync(resolve(process.cwd(), stylePath), 'utf8')) as {
        layers: StyleLayer[];
      };
      const beforeId = firstSymbolLayerId(mockMap(style.layers));
      expect(beforeId, stylePath).toBeTruthy();

      const idx = style.layers.findIndex((l) => l.id === beforeId);
      expect(idx, stylePath).toBeGreaterThan(0);

      // Every layer from beforeId onward must be a symbol layer — no roads,
      // bridges, or buildings may render on top of inserted transit layers.
      const above = style.layers.slice(idx);
      expect(above.every((l) => l.type === 'symbol'), stylePath).toBe(true);
    }
  });

  it('ignores non-symbol overlay layers already appended above the label stack', () => {
    const layers: StyleLayer[] = [
      { id: 'waterway_label', type: 'symbol' },
      { id: 'road_pri_fill', type: 'line' },
      { id: 'building', type: 'fill' },
      { id: 'place_city', type: 'symbol' },
      { id: 'roadname_major', type: 'symbol' },
      { id: 'user-location-dot', type: 'circle' },
    ];
    expect(firstSymbolLayerId(mockMap(layers))).toBe('place_city');
  });

  it('returns undefined when a style has no symbol layers', () => {
    const layers: StyleLayer[] = [
      { id: 'background', type: 'background' },
      { id: 'roads', type: 'line' },
    ];
    expect(firstSymbolLayerId(mockMap(layers))).toBeUndefined();
  });
});
