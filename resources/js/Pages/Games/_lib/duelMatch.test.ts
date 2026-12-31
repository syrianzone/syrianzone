import { describe, expect, it } from 'vitest';
import { chooseRival, duelResult, newSitting, nextSitting, outcomeFor, withResult, type Sitting } from './duelMatch';

const NEW = newSitting<'w' | 'b'>('w');
const FRIENDS = newSitting<'w' | 'b'>('w', 'friend');

describe('duelMatch', () => {
  it('says how a game ended for each side', () => {
    expect(outcomeFor(null, 'w')).toBe('draw');
    expect(outcomeFor('w', 'w')).toBe('win');
    expect(outcomeFor('w', 'b')).toBe('loss');
  });

  it('counts wins for the reader, or for each side between two friends', () => {
    expect(withResult({ ...NEW, human: 'b' }, 'b', 'w').tally).toEqual([1, 0]);
    expect(withResult({ ...NEW, human: 'b' }, 'w', 'w').tally).toEqual([0, 1]);
    expect(withResult(FRIENDS, 'w', 'w')).toMatchObject({ tally: [1, 0], beaten: [] });
    expect(withResult(FRIENDS, 'b', 'w').tally).toEqual([0, 1]);
    expect(withResult(NEW, null, 'w')).toEqual(NEW);
  });

  it('brings the next rival after a win and keeps the one who won', () => {
    expect(nextSitting(withResult(NEW, 'w', 'w'), 'w', 'b')).toMatchObject({ human: 'b', rival: 1, beaten: [0] });
    expect(nextSitting({ ...NEW, human: 'b' }, 'w', 'w')).toMatchObject({ human: 'w', rival: 0 });
    expect(nextSitting(NEW, undefined, 'b')).toMatchObject({ human: 'b', rival: 0 });
  });

  it('lets the reader choose who sits across, and goes on to whoever is not beaten yet', () => {
    const nour = chooseRival({ ...NEW, tally: [1, 2] }, 2);
    expect(nour).toEqual({ ...NEW, tally: [1, 2], rival: 2 });
    const won = withResult(nour, 'w', 'w');
    expect(won.beaten).toEqual([2]);
    expect(withResult(won, 'w', 'w').beaten).toEqual([2]);
    expect(nextSitting(won, 'w', 'b').rival).toBe(0);
    expect(nextSitting({ ...won, rival: 1, beaten: [2, 0, 1] }, 'w', 'b')).toMatchObject({ rival: 2, beaten: [] });
  });

  it('changes nothing between friends', () => {
    expect(nextSitting(FRIENDS, 'w', 'b')).toEqual(FRIENDS);
  });

  it('tells the last win as a win over all three', () => {
    const last: Sitting<'w' | 'b'> = { ...NEW, rival: 1, beaten: [0, 2, 1], tally: [3, 1] };
    expect(duelResult('arbaa', { ...last, rival: 2, beaten: [2] }, 'win').title).toBe('فزت!');
    expect(duelResult('arbaa', last, 'win').title).toBe('غلبت الكل!');
    expect(duelResult('arbaa', last, 'win').result.sides[1]).toMatchObject({ name: 'مكدوس، هادي ونور', total: '1' });
    expect(duelResult('arbaa', NEW, 'win').title).toBe('فزت!');
    expect(duelResult('arbaa', NEW, 'loss').title).toBe('الفوز لمكدوس');
  });
});
