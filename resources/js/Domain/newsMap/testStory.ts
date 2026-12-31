import { readStory } from './story';
import type { ApiStory, Story } from './types';

/** A small story for tests: a village's water is back, unless told otherwise. */
export function testStory(part: Partial<ApiStory> & { told?: [string, ApiStory['state']][] } = {}): Story {
  const { told = [['2026-12-20T12:00', 'open']], ...rest } = part;
  const steps = told.map(([at, state], i) => ({ link: `https://t.me/sana_gov/${i + 1}${rest.link ? `0${rest.link.length}` : ''}`, told_at: `${at}:00+03:00`, state, title: `الخبر ${i + 1}` }));
  const own = steps[steps.length - 1];
  return readStory({
    link: own.link,
    told_at: own.told_at,
    title: 'عودة المياه إلى الغدفة',
    short: null,
    reach: 'town',
    thing: 'water',
    state: own.state,
    number: null,
    places: [{ name: 'الغدفة', governorate: 'idlib', country: null, at: [36.7, 35.7] }],
    audience: null,
    abroad: [],
    steps: steps.length > 1 ? steps : [],
    follows: null,
    total: null,
    road: null,
    detour: null,
    ...rest,
  });
}
