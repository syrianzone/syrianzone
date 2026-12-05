// The theme record lives in resources/data/themes.json: the pre-paint script and
// Lib/theme.ts read it, and app.css keys the shared dark tokens off data-scheme
// instead of listing dark ids. These tests pin those three facts, and that the
// static swatch palette copied into the data file still equals the CSS tokens it
// mirrors (the swatch grid cannot read a theme that is not applied).
import { readFileSync } from 'node:fs';
import { fileURLToPath, URL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { SYSTEM_THEME, SYSTEM_THEME_DEFAULTS, THEME_REGISTRY, applyTheme, resolveTheme } from './theme';
import { appCss, contrastRatio, darkTokens, declarations, hslToHex, lightTokens, themeTokens } from './themeTokens.testing';

const read = (path: string) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');
const css = appCss;
const blade = read('../../views/app.blade.php');

describe('the single theme record', () => {
  it('declares a token block for every theme id', () => {
    for (const theme of THEME_REGISTRY) {
      if (theme.id === 'light') {
        expect(lightTokens['--background']).toBeDefined();
        continue;
      }
      if (theme.id === SYSTEM_THEME) continue;
      expect(Object.keys(declarations([`[data-theme="${theme.id}"]`])), theme.id).not.toHaveLength(0);
    }
  });

  it('keys the shared dark tokens and the dark variant off data-scheme only', () => {
    expect(darkTokens['--background']).toBeDefined();
    expect(css).toContain('@custom-variant dark (&:where([data-scheme="dark"], [data-scheme="dark"] *));');
    for (const theme of THEME_REGISTRY) {
      expect(css).not.toContain(`[data-theme="${theme.id}"],`);
    }
    expect(css).not.toMatch(/(^|[\s,])\.dark\b/);
  });

  it('declares color-scheme once per scheme, not once per theme', () => {
    const schemes = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
      .map(([, selectorList, body]) => ({
        selectors: selectorList.split(',').map((s) => s.trim()),
        scheme: body.match(/color-scheme:\s*(light|dark)/)?.[1],
      }))
      .filter((rule) => rule.scheme);

    // Light is the document default; dark is switched on by the scheme
    // attribute alone, so no theme id may carry it.
    expect(schemes.filter((rule) => rule.scheme === 'light').length).toBeGreaterThan(0);
    expect(schemes.filter((rule) => rule.scheme === 'dark').map((rule) => rule.selectors)).toEqual([
      ['[data-scheme="dark"]'],
    ]);
  });

  it('keeps every static swatch colour equal to the token it mirrors', () => {
    for (const theme of THEME_REGISTRY) {
      if (theme.id === SYSTEM_THEME) {
        const lightDefault = THEME_REGISTRY.find((entry) => entry.id === SYSTEM_THEME_DEFAULTS.light);
        const darkDefault = THEME_REGISTRY.find((entry) => entry.id === SYSTEM_THEME_DEFAULTS.dark);
        expect(lightDefault, 'system light default').toBeDefined();
        expect(darkDefault, 'system dark default').toBeDefined();
        expect(lightDefault?.isDark, 'system light default isDark').toBe(false);
        expect(darkDefault?.isDark, 'system dark default isDark').toBe(true);
        expect(theme.primary, theme.id).toBe(lightDefault?.primary);
        expect(theme.bg, theme.id).toBe(`linear-gradient(90deg, ${lightDefault?.bg} 50%, ${darkDefault?.bg} 50%)`);
        continue;
      }
      const tokens = themeTokens(theme.id, theme.isDark);
      expect(theme.bg.toLowerCase(), `${theme.id} bg`).toBe(hslToHex(tokens['--background']));
      expect(theme.primary.toLowerCase(), `${theme.id} primary`).toBe(hslToHex(tokens['--primary']));
    }
  });

  it('prints the dark ids from the data file instead of a hand-written list', () => {
    // The view reads the record through Facts, the one reader of resources/data,
    // and spells out none of the ids a hand-written list would have to name.
    // (`light`, `dark` and `system` are scheme words the script prints anyway.)
    expect(blade).toContain('Facts::themes()');
    expect(blade).not.toMatch(/dark-blue|dark-purple|dark-green|high-contrast|damascus-rose|jasmine/);
  });

  it('sets meta color-scheme in the head before the pre-paint script', () => {
    const meta = '<meta name="color-scheme" content="light dark">';
    const metaAt = blade.indexOf(meta);
    const scriptAt = blade.indexOf('data-theme');
    expect(metaAt).toBeGreaterThan(-1);
    expect(scriptAt).toBeGreaterThan(metaAt);
  });

  it('meets WCAG 2.1 contrast thresholds across all 14 concrete themes', () => {
    const concrete = THEME_REGISTRY.filter((entry) => entry.id !== SYSTEM_THEME);
    expect(concrete).toHaveLength(14);

    for (const theme of concrete) {
      const tokens = themeTokens(theme.id, theme.isDark);

      expect(
        contrastRatio(tokens['--primary'], tokens['--primary-foreground']),
        `${theme.id}: --primary vs --primary-foreground`,
      ).toBeGreaterThanOrEqual(4.5);

      expect(
        contrastRatio(tokens['--foreground'], tokens['--background']),
        `${theme.id}: --foreground vs --background`,
      ).toBeGreaterThanOrEqual(4.5);

      expect(
        contrastRatio(tokens['--card-foreground'], tokens['--card']),
        `${theme.id}: --card-foreground vs --card`,
      ).toBeGreaterThanOrEqual(4.5);

      for (const markToken of ['--sz-orbit', '--sz-bowl', '--sz-node'] as const) {
        expect(
          contrastRatio(tokens[markToken], tokens['--background']),
          `${theme.id}: ${markToken} vs --background`,
        ).toBeGreaterThanOrEqual(3.0);

        expect(
          contrastRatio(tokens[markToken], tokens['--card']),
          `${theme.id}: ${markToken} vs --card`,
        ).toBeGreaterThanOrEqual(3.0);
      }

      for (const sem of ['--success', '--warning', '--info'] as const) {
        const fg = `${sem}-foreground` as const;
        expect(tokens[sem], `${theme.id}: ${sem} defined`).toBeDefined();
        expect(tokens[fg], `${theme.id}: ${fg} defined`).toBeDefined();

        expect(
          contrastRatio(tokens[sem], tokens[fg]),
          `${theme.id}: ${sem} vs ${fg}`,
        ).toBeGreaterThanOrEqual(4.5);

        expect(
          contrastRatio(tokens[sem], tokens['--background']),
          `${theme.id}: ${sem} vs --background`,
        ).toBeGreaterThanOrEqual(3.0);

        expect(
          contrastRatio(tokens[sem], tokens['--card']),
          `${theme.id}: ${sem} vs --card`,
        ).toBeGreaterThanOrEqual(3.0);
      }
    }
  });
});

describe('applyTheme', () => {
  // Minimal document stub: applyTheme only touches <html ...> and the
  // color-scheme meta, so nothing here needs a real DOM. The attributes it
  // leaves behind are what the page paints from, so the assertions read them
  // back as a set rather than as a sequence of calls.
  function withDocument(metaPresent: boolean, assertions: (attributes: Record<string, string>) => void) {
    const attributes: Record<string, string> = {};
    const record = (target: string) => (name: string, value: string) => {
      attributes[`${target}.${name}`] = value;
    };
    const previous = (globalThis as { document?: unknown }).document;
    (globalThis as { document?: unknown }).document = {
      documentElement: { setAttribute: record('html') },
      querySelector: () => (metaPresent ? { setAttribute: record('meta') } : null),
    };
    try {
      assertions(attributes);
    } finally {
      (globalThis as { document?: unknown }).document = previous;
    }
  }

  it('sets the theme and its scheme together', () => {
    withDocument(true, (attributes) => {
      for (const theme of THEME_REGISTRY.filter((entry) => entry.id !== SYSTEM_THEME)) {
        for (const key of Object.keys(attributes)) delete attributes[key];
        applyTheme(theme.id);
        const scheme = theme.isDark ? 'dark' : 'light';
        expect(attributes).toEqual({
          'html.data-theme': theme.id,
          'html.data-scheme': scheme,
          'meta.content': scheme,
        });
      }
    });
  });

  it('does nothing when the meta is absent', () => {
    withDocument(false, () => {
      expect(() => applyTheme('dark')).not.toThrow();
    });
  });

  it('resolves the system preference to nili in light mode and nili-night in dark mode', () => {
    const previousWindow = (globalThis as { window?: unknown }).window;
    const withDarkScheme = (matches: boolean, run: () => void) => {
      (globalThis as { window?: unknown }).window = {
        matchMedia: () => ({ matches }),
      };
      try {
        run();
      } finally {
        (globalThis as { window?: unknown }).window = previousWindow;
      }
    };

    withDarkScheme(false, () => {
      expect(resolveTheme(SYSTEM_THEME)).toBe('nili');
      withDocument(true, (attributes) => {
        applyTheme(SYSTEM_THEME);
        expect(attributes).toEqual({
          'html.data-theme': 'nili',
          'html.data-scheme': 'light',
          'meta.content': 'light',
        });
      });
    });

    withDarkScheme(true, () => {
      expect(resolveTheme(SYSTEM_THEME)).toBe('nili-night');
      withDocument(true, (attributes) => {
        applyTheme(SYSTEM_THEME);
        expect(attributes).toEqual({
          'html.data-theme': 'nili-night',
          'html.data-scheme': 'dark',
          'meta.content': 'dark',
        });
      });
    });
  });
});
