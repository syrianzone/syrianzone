import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { HouseAudio } from '../../_lib/kahraba/houseAudio';
import { NEW_HERE } from '../../_lib/kahraba/kept';
import { Ending } from './Ending';

const wordsOf = (jobs: number): string => {
  const result = { level: 1, jobs, nights: 3, visits: 9, trips: 2, why: 'surge' as const };
  const html = renderToStaticMarkup(<Ending result={result} record={false} best={40} kept={NEW_HERE} keep={() => undefined} audio={{} as HouseAudio} onAgain={() => undefined} />);
  return /sz-kah__huge">(.*?)<\/p>/.exec(html)![1].replace(/<[^>]+>/g, '').trim();
};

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
});
