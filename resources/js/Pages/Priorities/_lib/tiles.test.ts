import { describe, expect, it } from 'vitest';
import themes from '../../../../data/themes.json';
import { contrastRatio, darkTokens, hslToHex, hslToRgb, lightTokens, themeTokens } from '@/Lib/themeTokens.testing';
import { INITIAL_TOPICS } from '../data';
import { pictureTile, tileToken } from './tiles';

const glazes = INITIAL_TOPICS.map((topic) => tileToken(topic.id));

describe('the glazes of the files', () => {
  it('are six different ones', () => {
    expect(new Set(glazes).size).toBe(INITIAL_TOPICS.length);
  });

  it('are the same in the picture as on the page', () => {
    for (const { id } of INITIAL_TOPICS) {
      expect(pictureTile(id, false)).toBe(hslToHex(lightTokens[tileToken(id)]));
      expect(pictureTile(id, true)).toBe(hslToHex(darkTokens[tileToken(id)]));
    }
  });

  it('stand out from the card in every theme', () => {
    for (const theme of themes.themes.filter((entry) => entry.id !== 'system')) {
      const tokens = themeTokens(theme.id, theme.isDark);
      for (const glaze of glazes) {
        const ratio = contrastRatio(hslToRgb(tokens[glaze]), hslToRgb(tokens['--card']));
        expect(ratio, `${glaze} on ${theme.id}`).toBeGreaterThanOrEqual(3);
      }
    }
  });
});
