/**
 * Structural accessibility and RTL guardrails across all React TSX files.
 *
 * Keeps high-signal regressions from slipping past typecheck/ESLint:
 *  - Every Radix DialogContent has both DialogTitle and DialogDescription.
 *  - Every Radix SheetContent has both SheetTitle and SheetDescription.
 *  - Every AlertDialogContent opened without a trigger says where the focus goes when it closes.
 *  - One copy of the Radix parts through which open dialogs know about each other.
 *  - Zero physical RTL spacing utilities (ml/mr/pl/pr) outside deliberate dir="ltr" islands.
 *  - Zero physical RTL directional utilities (left/right, text-left/right, border-l/r, rounded-l/r)
 *    outside deliberate dir="ltr" islands or geometric allowlist.
 *  - Zero clickable <Badge onClick> controls (use <FilterChip> or <Button>).
 *  - Zero row-level opacity-* classes on <tr> or <TableRow> (use a surface tint like bg-muted/35).
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const JS_DIR = path.dirname(fileURLToPath(import.meta.url));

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

const TSX_FILES = walkTsx(JS_DIR).map((file) => ({
  relative: toRelative(file),
  source: stripComments(readFileSync(file, 'utf8')),
}));

describe('a11y and RTL structural guardrails', () => {
  it('every file rendering <DialogContent also renders DialogTitle and DialogDescription', () => {
    const offenders = TSX_FILES.filter(
      ({ source }) =>
        /<DialogContent\b/.test(source) &&
        (!source.includes('DialogTitle') || !source.includes('DialogDescription')),
    ).map(({ relative }) => relative);

    expect(offenders).toEqual([]);
  });

  it('every file rendering <SheetContent also renders SheetTitle and SheetDescription', () => {
    const offenders = TSX_FILES.filter(
      ({ source }) =>
        /<SheetContent\b/.test(source) &&
        (!source.includes('SheetTitle') || !source.includes('SheetDescription')),
    ).map(({ relative }) => relative);

    expect(offenders).toEqual([]);
  });

  it('every <AlertDialogContent without a trigger says where the focus goes when it closes', () => {
    const offenders = TSX_FILES.filter(
      ({ source }) =>
        /<AlertDialogContent\b/.test(source) &&
        !source.includes('<AlertDialogTrigger') &&
        !source.includes('onCloseAutoFocus'),
    ).map(({ relative }) => relative);

    expect(offenders).toEqual([]);
  });

  it('installs one copy of the Radix parts through which open dialogs know about each other', () => {
    // With two copies, answering a confirmation closes the dialog underneath it.
    const lock = readFileSync(path.join(JS_DIR, '../../bun.lock'), 'utf8');
    const extraCopies = lock.match(/"[^"]+\/@radix-ui\/react-(?:dismissable-layer|focus-scope)(?=": \[)/g) ?? [];

    expect(extraCopies).toEqual([]);
  });

  it('uses logical RTL spacing utilities instead of physical ml/mr/pl/pr', () => {
    const physicalSpacing = /\b(?:ml|mr|pl|pr)-[0-9a-z\[]/;
    const offenders: string[] = [];

    for (const { relative, source } of TSX_FILES) {
      const lines = source.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!physicalSpacing.test(line)) continue;
        // Allow deliberate dir="ltr" islands on the same line or immediate wrapper.
        const context = lines.slice(Math.max(0, i - 3), i + 1).join('\n');
        if (/dir=["']ltr["']/.test(context)) continue;
        offenders.push(`${relative}:${i + 1}: ${line.trim()}`);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('uses logical RTL directional utilities instead of physical left/right/border-l/r/rounded-l/r/text-left/right', () => {
    // Allow symmetric horizontal centering (`left-1/2`, `left-[50%]`) paired with `-translate-x-1/2`,
    // plus an explicit minimal geometric allowlist.
    const physicalDirectional =
      /(?<![\w-])(?:(?:sm:|md:|lg:|xl:|2xl:|hover:|focus:|focus-visible:|group-hover:|rtl:|ltr:)?(?:-?(?:left|right)-(?!1\/2\b|\[50%\])(?:[0-9]|auto\b|full\b|px\b|\[)|text-(?:left|right)(?![\w-])|border-[lr](?:-[0-9a-z\[]|(?![\w-]))|rounded-[lr](?:-[0-9a-z\[]|(?![\w-]))))/;
    const geometricAllowlist = new Set([
      // Sheet primitive defines explicit physical `side="left"` and `side="right"` variants.
      'Components/ui/sheet.tsx',
      // Cartesian X/Y compass chart plots physical left/right axis labels against `left: %` coordinates.
      'Pages/Compass/components/CompassCanvas.tsx',
    ]);
    const offenders: string[] = [];

    for (const { relative, source } of TSX_FILES) {
      if (geometricAllowlist.has(relative)) continue;
      const lines = source.split('\n');
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        if (!physicalDirectional.test(line)) continue;
        // Allow deliberate dir="ltr" islands on the same element or immediate wrapper.
        const context = lines
          .slice(Math.max(0, i - 5), Math.min(lines.length, i + 4))
          .join('\n');
        if (/dir=["']ltr["']/.test(context)) continue;
        offenders.push(`${relative}:${i + 1}: ${line.trim()}`);
      }
    }

    expect(offenders).toEqual([]);
  });

  it('never attaches onClick to <Badge> (use FilterChip or Button instead)', () => {
    const offenders = TSX_FILES.filter(({ source }) =>
      /<Badge\b[^>]*\bonClick\b/.test(source),
    ).map(({ relative }) => relative);

    expect(offenders).toEqual([]);
  });

  it('never applies row-level opacity-* classes to <tr> or <TableRow> (use bg-muted/35 instead)', () => {
    const rowTagWithOpacity = /<(?:tr|TableRow)\b[^>]*\bopacity-\d+/g;
    const offenders: string[] = [];

    for (const { relative, source } of TSX_FILES) {
      let match: RegExpExecArray | null;
      while ((match = rowTagWithOpacity.exec(source)) !== null) {
        const line = source.slice(0, match.index).split('\n').length;
        offenders.push(`${relative}:${line}: ${match[0].replace(/\s+/g, ' ').trim()}`);
      }
      rowTagWithOpacity.lastIndex = 0;
    }

    expect(offenders).toEqual([]);
  });
});
