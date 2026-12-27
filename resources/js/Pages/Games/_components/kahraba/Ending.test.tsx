import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { HouseAudio } from '../../_lib/kahraba/houseAudio';
import { NEW_HERE, type Kept } from '../../_lib/kahraba/kept';
import { Ending } from './Ending';

const pageOf = (jobs: number, kept: Kept): string => {
  const result = { level: 1, jobs, nights: 3, visits: 9, trips: 2, why: 'surge' as const };
  return renderToStaticMarkup(<Ending result={result} record={false} best={40} kept={kept} keep={() => undefined} audio={{} as HouseAudio} onAgain={() => undefined} />);
};
const wordsOf = (jobs: number): string => /sz-kah__huge">(.*?)<\/p>/.exec(pageOf(jobs, NEW_HERE))![1].replace(/<[^>]+>/g, '').trim();

describe('the end', () => {
  it.each([
    [0, '0 شغلة'],
    [1, 'شغلة'],
    [2, 'شغلتين'],
    [7, '7 شغلات'],
    [24, '24 شغلة'],
    [104, '104 شغلات'],
  ])('counts %i as «%s»', (jobs, words) => {
    expect(wordsOf(jobs)).toBe(words);
  });

  it('sets a plate for every neighbour, and fills those who came', () => {
    const html = pageOf(4, { ...NEW_HERE, dishes: ['homs', 'daraa'] });
    expect(html).toContain('سفرة الجيران: 2 من 10');
    expect(html.match(/sz-kah__dish/g)!.length - 2 * html.match(/sz-kah__dish--empty/g)!.length).toBe(2);
    expect(html).toContain('مليحي حوراني');
    expect(html).not.toContain('ثرود بامية');
  });
});
