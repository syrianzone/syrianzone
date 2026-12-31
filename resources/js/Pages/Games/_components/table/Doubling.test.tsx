import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { cardOf } from '../../_lib/cardOnline';
import { DoublePanel, SettledDoubles } from './Doubling';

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

  it('tells the king of hearts from the queen of hearts: in الكومبلكس one costs −150 and the other −50', () => {
    const drawn = (id: string) => markup([{ card: cardOf(id), name: 'هادي' }]).match(/sz-dbl__mark.*?<\/span><\/span>/)![0].replace(/<[^>]+>/g, '');
    expect(drawn('H13')).toContain('K');
    expect(drawn('H12')).toContain('Q');
  });
});

describe('what a double costs', () => {
  const stakes = (contract: React.ComponentProps<typeof DoublePanel>['contract'], ...ids: string[]) =>
    renderToStaticMarkup(<DoublePanel cards={ids.map(cardOf)} contract={contract} large={false} onSay={() => undefined} />).match(/sz-dbl__stakes">(.*?)<\/p>/)![1].replace(/<[^>]+>/g, '');

  it('is one price for one card, picked from the start', () => {
    expect(stakes('kingOfHearts', 'H13')).toBe('الآكل −150لك +75');
    expect(stakes('complex', 'D12')).toBe('الآكل −60لك +25');
  });

  it('is the price of each when they cost the same, and of all when they do not', () => {
    expect(stakes('queens', 'S12', 'D12')).toContain('كل بنت:الآكل −25');
    expect(stakes('complex', 'H13', 'S12')).toContain('كلهن:الآكل −100');
  });
});
