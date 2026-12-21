import { existsSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..', 'public', 'fonts', 'map');
const stacks = ['IBM Plex Sans Arabic Regular', 'IBM Plex Sans Arabic Bold'];

// Every 256-codepoint block a basemap label has asked for. 256-1279 carry the
// accented Latin and diacritics of transliterated names: /mishwar requested
// them and got the app's HTML 404 page instead.
const blocks = [0, 256, 512, 768, 1024, 1536, 1792, 8192, 64256, 64512, 64768, 65024];

describe('map glyph files', () => {
  it.each(stacks.flatMap((stack) => blocks.map((start) => [stack, start] as const)))(
    '%s has the %i block',
    (stack, start) => {
      const file = join(root, stack, `${start}-${start + 255}.pbf`);
      expect(existsSync(file), file).toBe(true);
      expect(statSync(file).size).toBeGreaterThan(0);
    },
  );
});
