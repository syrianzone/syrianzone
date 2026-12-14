import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Square } from 'chess.js';
import Annotations, { toggleMark, type Mark } from './Annotations';

describe('private board annotations', () => {
  const arrow: Mark = { from: 'e2', to: 'e4' };
  const square: Mark = { from: 'e2', to: 'e2' };

  it('toggles a directed arrow separately from a square highlight or a reversed arrow', () => {
    const reverse = { from: arrow.to, to: arrow.from };
    const marks = toggleMark([arrow, square], reverse);
    expect(toggleMark(marks, arrow)).toEqual([square, reverse]);
    expect(toggleMark(marks, square)).toEqual([arrow, reverse]);
    expect(toggleMark([], arrow)).toEqual([arrow]);
  });

  it('anchors both marks to board coordinates when flipped', () => {
    const squares = [...'87654321'].flatMap(rank => [...'abcdefgh'].map(file => file + rank as Square));
    const draw = () => renderToStaticMarkup(<Annotations squares={squares} marks={[arrow, square]} />);
    expect(draw()).toContain('translate(4.5 6.5)');
    expect(draw()).toContain('x="4" y="6"');
    squares.reverse();
    expect(draw()).toContain('translate(3.5 1.5)');
    expect(draw()).toContain('x="3" y="1"');
  });
});
