import { describe, expect, it } from 'vitest';
import { reactionWindow } from './chessReactions';

describe('chess reaction window', () => {
  const times = { server_now: '2026-01-02T15:00:24Z', updated_at: '2026-01-02T15:00:00Z' };

  it('only enables reactions once a game starts', () => {
    expect(reactionWindow({ status: 'waiting', ...times })).toBe(0);
    expect(reactionWindow({ status: 'cancelled', ...times })).toBe(0);
    expect(reactionWindow({ status: 'active', ...times })).toBe(Infinity);
  });

  it('does not renew the 30-second postgame window when revisiting a game', () => {
    expect(reactionWindow({ status: 'finished', ...times })).toBe(6000);
    expect(reactionWindow({ status: 'finished', ...times, server_now: '2026-01-02T15:00:31Z' })).toBe(0);
  });
});
