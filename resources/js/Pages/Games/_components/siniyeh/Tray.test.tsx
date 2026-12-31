import React, { createRef } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { newRun, type Mode, type Run } from '../../_lib/siniyeh/game';
import { SIDE } from '../../_lib/siniyeh/tray';
import { TrayBoard } from './Tray';

/** The rows as a screen reader goes through them: a name, then its cells. */
function rowsOf(mode: Mode, lay: Record<number, number>): string[][] {
  const bare = newRun(mode, 'medium', 1);
  const run: Run = { ...bare, tray: bare.tray.map((_, cell) => lay[cell] ?? null) };
  const html = renderToStaticMarkup(<TrayBoard run={run} effect={null} held={null} trayRef={createRef()} onPress={() => undefined} />);
  return [...html.matchAll(/<tr>(.*?)<\/tr>/g)].map(([, row]) => [...row.matchAll(/<t[hd][^>]*>(.*?)<\/t[hd]>/g)].map(([, text]) => text)).slice(1);
}

describe('the tray for whoever plays by ear', () => {
  it('says what lies in every cell, by row and column', () => {
    const rows = rowsOf('shop', { 0: 1, [SIDE + 7]: 6 });
    expect(rows).toHaveLength(SIDE);
    expect(rows[0]).toEqual(['صف 1', 'مبرومة', ...Array<string>(7).fill('فاضية')]);
    expect(rows[1]).toEqual(['صف 2', ...Array<string>(7).fill('فاضية'), 'شعيبيات']);
  });

  it('knows no sweets in the classic', () => {
    expect(rowsOf('classic', { 0: 1 })[0].slice(0, 3)).toEqual(['صف 1', 'مليانة', 'فاضية']);
  });
});
