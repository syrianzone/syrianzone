/**
 * Structural layout guardrails across React TSX pages and chrome.
 *
 * Prevents page width and double-padding regressions:
 *  - No page nests <PageHeader> inside <PageBody> (PageHeader already wraps its
 *    own PageShell, so nesting doubles horizontal padding and misaligns edges).
 *  - Navbar.tsx never combines Tailwind's `.container` with `max-w-[76rem]`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const JS_DIR = path.dirname(fileURLToPath(import.meta.url));
const PAGES_DIR = path.join(JS_DIR, 'Pages');

function walkTsx(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return walkTsx(full);
    if (entry.name.endsWith('.tsx') && !entry.name.endsWith('.test.tsx')) {
      return [full];
    }
    return [];
  });
}

function toRelative(file: string): string {
  return path.relative(JS_DIR, file).split(path.sep).join('/');
}

/** Strip block and line comments so JSDoc examples do not trigger structural rules. */
function stripComments(source: string): string {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

function hasPageHeaderInsidePageBody(source: string): boolean {
  const tokenRe = /<PageBody\b[^>]*\/?>|<\/PageBody>|<PageHeader\b/g;
  let depth = 0;

  for (const match of source.matchAll(tokenRe)) {
    const token = match[0];
    if (token.startsWith('</PageBody')) {
      depth = Math.max(0, depth - 1);
    } else if (token.startsWith('<PageBody')) {
      if (!token.endsWith('/>')) {
        depth += 1;
      }
    } else if (token.startsWith('<PageHeader') && depth > 0) {
      return true;
    }
  }

  return false;
}

const PAGE_TSX_FILES = walkTsx(PAGES_DIR).map((file) => ({
  relative: toRelative(file),
  source: stripComments(readFileSync(file, 'utf8')),
}));

describe('layout structural guardrails', () => {
  it('never nests <PageHeader> inside <PageBody> in any page', () => {
    const offenders = PAGE_TSX_FILES.filter(({ source }) =>
      hasPageHeaderInsidePageBody(source),
    ).map(({ relative }) => relative);

    expect(offenders).toEqual([]);
  });

  it('never combines Tailwind .container with max-w-[76rem] in Navbar.tsx', () => {
    const navbarSource = stripComments(
      readFileSync(path.join(JS_DIR, 'Components/Navbar.tsx'), 'utf8'),
    );
    const offenders = navbarSource
      .split('\n')
      .map((line, index) => ({ line, number: index + 1 }))
      .filter(({ line }) => /\bcontainer\b/.test(line) && line.includes('max-w-[76rem]'))
      .map(({ number, line }) => `Components/Navbar.tsx:${number}: ${line.trim()}`);

    expect(offenders).toEqual([]);
  });

  it('keeps the homepage top bar the same height as the shared Navbar', () => {
    // The homepage draws its own header instead of <Navbar>. If its rows are a
    // different height, every navigation to or from `/` shifts the page by the
    // difference, and `--sz-navbar-h` (app.css) stops describing it.
    const rowHeights = (relative: string) => {
      const source = stripComments(readFileSync(path.join(JS_DIR, relative), 'utf8'));
      const header = source.match(/<header\b[\s\S]*?<\/header>/)?.[0] ?? '';
      // The header's direct rows: the divs that lay out its items.
      return [...header.matchAll(/<div className="([^"]*\bitems-center\b[^"]*)"/g)]
        .map((m) => m[1].match(/(?:^|\s)(h-\d+)(?:\s|$)/)?.[1])
        .filter((h): h is string => h !== undefined && Number(h.slice(2)) >= 12);
    };

    expect(rowHeights('Components/Navbar.tsx')).toEqual(['h-16']);
    expect(rowHeights('Pages/Home.tsx')).toEqual(['h-16', 'h-16']);
    expect(readFileSync(path.join(JS_DIR, '../css/app.css'), 'utf8')).toContain(
      '--sz-navbar-h: calc(4rem + 1px);',
    );
  });

  it('reserves the page scrollbar space so pages without a scrollbar do not shift', () => {
    // With classic scrollbars, a page that does not scroll (the transit map)
    // is wider than one that does, so the header jumped on every navigation to
    // it. The reserved gutter makes the scroll lock's body padding redundant,
    // so that padding must stay neutralised or opening a dialog shifts the page.
    const css = readFileSync(path.join(JS_DIR, '../css/app.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    expect(css).toMatch(/\nhtml\s*\{[^}]*scrollbar-gutter:\s*stable;/);
    expect(css).toMatch(/html body\[data-scroll-locked\]\s*\{[^}]*margin-right:\s*0 !important;/);

    // `100vw` includes the reserved gutter, so a full-width element sized with
    // it overflows by the scrollbar width. Use `w-full` / `inset-x-0` instead.
    const offenders = PAGE_TSX_FILES.concat(
      ['Components', 'Domain'].flatMap((dir) =>
        walkTsx(path.join(JS_DIR, dir)).map((file) => ({
          relative: toRelative(file),
          source: stripComments(readFileSync(file, 'utf8')),
        })),
      ),
    )
      .filter(({ source }) => /(?<![\w-])(?:min-)?w-(?:screen|\[100vw\])(?![\w-])/.test(source))
      .map(({ relative }) => relative);
    expect(offenders).toEqual([]);
  });
});
