import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { AtlasSummary } from '@/Domain/atlas/units';
import { DataTable } from './DataTable';

const summary = {
  indicators: [
    { key: 'population_total', group: 'population', source: 'dtm-baseline', label_ar: 'عدد السكان (تقدير)', unit_ar: 'نسمة', kind: 'count', scale: 'sequential', decimals: 0 },
    { key: 'idps', group: 'displacement', source: 'dtm-baseline', label_ar: 'النازحون', unit_ar: 'نسمة', kind: 'count', scale: 'sequential', decimals: 0 },
  ],
  units: [
    { id: 'gov:aleppo', level: 'governorate', governorate_id: 'aleppo', name_ar: 'حلب' },
    { id: 'dist:jebel-saman', level: 'district', governorate_id: 'aleppo', name_ar: 'جبل سمعان' },
  ],
  values: { population_total: { 'gov:aleppo': 4_000_000 }, idps: {} },
} as unknown as AtlasSummary;

const html = renderToStaticMarkup(<DataTable summary={summary} />);

/** The class lists of every element of one tag, in order. */
function classesOf(tag: string, markup: string): string[][] {
  return [...markup.matchAll(new RegExp(`<${tag}\\b[^>]*class="([^"]*)"`, 'g'))].map((m) => m[1].split(' '));
}

describe('DataTable', () => {
  it('scrolls inside a box no taller than the window, so its sideways scrollbar stays in view', () => {
    const region = html.match(/<div class="([^"]*)" role="region" aria-label="جدول بيانات المحافظات والمناطق"/);
    expect(region).not.toBeNull();
    expect(region![1].split(' ')).toEqual(expect.arrayContaining(['overflow-auto', 'max-h-[calc(100dvh-6rem)]']));
  });

  it('prints every row: the height cap is lifted on paper', () => {
    const region = html.match(/<div class="([^"]*)" role="region" aria-label="جدول بيانات المحافظات والمناطق"/);
    expect(region![1].split(' ')).toContain('print:max-h-none');
  });

  it('pins every column heading to the top of the box on a solid background', () => {
    const thead = html.slice(html.indexOf('<thead'), html.indexOf('</thead>'));
    const headings = classesOf('th', thead);
    expect(headings).toHaveLength(3);
    for (const classes of headings) {
      expect(classes).toEqual(expect.arrayContaining(['sticky', 'top-0', 'bg-muted']));
    }
  });

  it('keeps the corner heading above the pinned row and column headings', () => {
    const thead = html.slice(html.indexOf('<thead'), html.indexOf('</thead>'));
    const [corner, ...rest] = classesOf('th', thead);
    expect(corner).toEqual(expect.arrayContaining(['start-0', 'z-20']));
    for (const classes of rest) expect(classes).toContain('z-10');
  });

  it('shows a dash, not zero, for a figure with no data', () => {
    expect(html).toContain('4,000,000');
    expect(html).toContain('—');
  });
});
