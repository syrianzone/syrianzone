import { describe, expect, it } from 'vitest';
import { withFresh } from '@/Domain/newsMap/select';
import { testStory } from '@/Domain/newsMap/testStory';
import { dayNumber } from '@/Domain/newsMap/time';
import { firstDayAsked } from './useStories';

describe('asking for fresh news', () => {
  const edge = dayNumber('2026-09-27');
  const from = (by: 'clock' | 'hand', hasRecent = true) => firstDayAsked(by, hasRecent, edge, '2026-12-28T01:21');
  const kept = testStory({ link: 'https://t.me/a/1', told: [['2026-12-27T10:00', 'open']] });
  const takenOff = testStory({ link: 'https://t.me/a/22', told: [['2026-11-20T10:00', 'open']] });

  it('a press takes off what an editor took off, also weeks ago', () => {
    expect(withFresh([kept, takenOff], [kept], from('hand'))).toEqual([kept]);
  });

  it('the clock asks for the last days only, once the recent news is there', () => {
    expect(from('clock')).toBe(dayNumber('2026-12-22'));
    expect(from('clock', false)).toBe(edge);
  });
});
