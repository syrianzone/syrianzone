import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SyriaGovernoratesMap } from './SyriaGovernoratesMap';

const shape = (id: string, name_ar: string, label_x: number, label_y: number) => ({
  id, name_ar, path: 'M0 0Z', label_x, label_y,
});

const svgMap = {
  viewBox: '0 0 600 544',
  width: 600,
  height: 544,
  shapes: [
    shape('aleppo', 'حلب', 165.4, 135.8),
    shape('damascus', 'دمشق', 71.3, 404.6),
    shape('quneitra', 'القنيطرة', 31.4, 455.6),
  ],
};

/** The markup of the link to one governorate. */
function linkTo(html: string, id: string): string {
  const match = html.match(new RegExp(`<a href="/governorates/${id}"[\\s\\S]*?</a>`));
  expect(match, id).not.toBeNull();
  return match![0];
}

describe('SyriaGovernoratesMap', () => {
  const html = renderToStaticMarkup(<SyriaGovernoratesMap svgMap={svgMap} />);

  it('labels a large governorate inside its shape, with no leader line', () => {
    const aleppo = linkTo(html, 'aleppo');
    expect(aleppo).toContain('x="165.4" y="135.8"');
    expect(aleppo).toContain('>حلب</text>');
    expect(aleppo).not.toContain('<line');
  });

  it.each([
    ['damascus', 'دمشق'],
    ['quneitra', 'القنيطرة'],
  ])('labels %s beside its shape, tied to it by a line from the shape', (id, name) => {
    const link = linkTo(html, id);
    const shapeOf = svgMap.shapes.find((s) => s.id === id)!;

    expect(link).toContain(`>${name}</text>`);
    expect(link).not.toContain(`x="${shapeOf.label_x}" y="${shapeOf.label_y}"`);
    expect(link).toContain(`<line x1="${shapeOf.label_x}" y1="${shapeOf.label_y}"`);
  });
});
