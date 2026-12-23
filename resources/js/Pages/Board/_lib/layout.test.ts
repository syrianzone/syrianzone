import { describe, expect, it } from 'vitest';
import { activeDashboard, addDashboard, addWidget, colsAt, selectDashboard, spanAt, updateWidgetConfig } from './layout';
import { defaultDoc, findWidget } from './registry';
import type { Breakpoint } from './types';

function notesWidget() {
  const def = findWidget('notes');
  if (!def) throw new Error('notes widget missing');
  return def;
}

describe('updateWidgetConfig', () => {
  it('patches a widget on a dashboard that is no longer active', () => {
    // a note on dashboard A flushes its last edit after the visitor switched to B
    let doc = addWidget(defaultDoc(), notesWidget());
    const first = activeDashboard(doc);
    const note = first.widgets[first.widgets.length - 1];
    doc = addDashboard(doc, 'B');
    expect(activeDashboard(doc).id).not.toBe(first.id);

    const next = updateWidgetConfig(doc, note.i, { text: 'آخر سطر' });
    const saved = next.dashboards.find((d) => d.id === first.id)?.widgets.find((w) => w.i === note.i);
    expect(saved?.c.text).toBe('آخر سطر');
    expect(next.activeId).toBe(doc.activeId);
  });

  it('returns the same document for an unknown widget', () => {
    const doc = selectDashboard(defaultDoc(), defaultDoc().activeId);
    expect(updateWidgetConfig(doc, 'w_missing', { text: 'x' })).toBe(doc);
  });
});

describe('the default board', () => {
  // The grid's own dense placement: each widget takes the first free cells.
  function emptyCells(bp: Breakpoint): number {
    const cols = colsAt(bp);
    const taken = new Set<string>();
    let rows = 0;
    for (const widget of activeDashboard(defaultDoc()).widgets) {
      const span = spanAt(widget.w, bp);
      const cells = (row: number, col: number) =>
        Array.from({ length: widget.h * span }, (_, n) => `${row + Math.floor(n / span)}:${col + (n % span)}`);
      let row = 0;
      let col = 0;
      while (cells(row, col).some((cell) => taken.has(cell))) {
        col += 1;
        if (col + span > cols) { col = 0; row += 1; }
      }
      cells(row, col).forEach((cell) => taken.add(cell));
      rows = Math.max(rows, row + widget.h);
    }
    return rows * cols - taken.size;
  }

  it.each<Breakpoint>(['sm', 'md', 'lg'])('leaves no hole at %s', (bp) => {
    expect(emptyCells(bp)).toBe(0);
  });
});
