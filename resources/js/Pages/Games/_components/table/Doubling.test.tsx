import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cardOf } from '../../_lib/cardOnline';
import { SettledDoubles } from './Doubling';

const markup = (doubles: React.ComponentProps<typeof SettledDoubles>['doubles']) => renderToStaticMarkup(<SettledDoubles doubles={doubles} />);

describe('the doubled cards in the result', () => {
  it('names whoever doubled the king, so a −150 explains itself', () => {
    const king = markup([{ card: cardOf('H13'), name: 'مكدوس' }]);
    expect(king).toContain('×2');
    expect(king).toContain('<bdi>مكدوس</bdi>');
    expect(king).toContain('دبل مكدوس: ');
  });

  it('calls the reader «أنت», and shows nothing where nobody doubled', () => {
    expect(markup([{ card: cardOf('S12'), name: null }])).toContain('<bdi>أنت</bdi>');
    expect(markup([])).toBe('');
  });
});
