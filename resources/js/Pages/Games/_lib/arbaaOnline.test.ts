import { describe, expect, it } from 'vitest';
import type { ArbaaGame } from '@/Domain/arbaa/types';
import {
  describeNewMoves,
  endText,
  formatCountdown,
  formatDelta,
  gameToState,
  handleError,
  isLive,
  isNewer,
  msLeft,
  resultFor,
  sideOf,
  statusText,
  winningCells,
} from './arbaaOnline';

function makeGame(overrides: Partial<ArbaaGame> = {}): ArbaaGame {
  return {
    code: 'abcd1234',
    status: 'active',
    pace: 'live',
    turn_seconds: 120,
    moves: '',
    turn: 1,
    players: { one: { handle: 'Sami', rating: 1200 }, two: { handle: 'ليلى', rating: 1250 } },
    winner: null,
    end_reason: null,
    winning_line: [],
    rated: false,
    rating_change: null,
    turn_deadline_at: '2026-12-13T10:02:00Z',
    created_at: '2026-12-13T10:00:00Z',
    updated_at: '2026-12-13T10:00:00Z',
    version: 1,
    ...overrides,
  };
}

describe('handleError', () => {
  it('accepts Arabic, Latin, digits and underscores within 3–20 characters', () => {
    expect(handleError('sami_99')).toBeNull();
    expect(handleError('ليلى')).toBeNull();
    expect(handleError('  abc  ')).toBeNull();
  });

  it('refuses empty, short, long and symbol handles', () => {
    expect(handleError('')).not.toBeNull();
    expect(handleError('ab')).toContain('قصير');
    expect(handleError('a'.repeat(21))).toContain('طويل');
    expect(handleError('sa mi')).not.toBeNull();
    expect(handleError('sami!')).not.toBeNull();
  });
});

describe('gameToState', () => {
  it('replays the move string onto the board', () => {
    const state = gameToState(makeGame({ moves: '44' }));
    // Column 4 is index 3; bottom row is row 5.
    expect(state.board[5 * 7 + 3]).toBe(1);
    expect(state.board[4 * 7 + 3]).toBe(2);
    expect(state.turn).toBe(1);
  });

  it('draws an empty board for an unreadable move string', () => {
    expect(gameToState(makeGame({ moves: '9x' })).moves).toEqual([]);
  });

  it('prefers the server winning line', () => {
    const game = makeGame({ moves: '1212121', winning_line: [14, 21, 28, 35] });
    expect(winningCells(game, gameToState(game))).toEqual([14, 21, 28, 35]);
    const local = makeGame({ moves: '1212121' });
    expect(winningCells(local, gameToState(local))).toHaveLength(4);
  });
});

describe('sides and versions', () => {
  it('finds the side of a handle case-insensitively', () => {
    const game = makeGame();
    expect(sideOf(game, 'sami')).toBe(1);
    expect(sideOf(game, 'ليلى')).toBe(2);
    expect(sideOf(game, 'other')).toBeNull();
    expect(sideOf(game, null)).toBeNull();
  });

  it('only takes newer versions of the same game', () => {
    const shown = makeGame({ version: 5 });
    expect(isNewer(shown, makeGame({ version: 6 }))).toBe(true);
    expect(isNewer(shown, makeGame({ version: 5 }))).toBe(false);
    expect(isNewer(shown, makeGame({ version: 4 }))).toBe(false);
    expect(isNewer(shown, makeGame({ code: 'zzzz9999', version: 1 }))).toBe(true);
    expect(isNewer(null, shown)).toBe(true);
  });

  it('treats waiting and active as live', () => {
    expect(isLive(makeGame({ status: 'waiting' }))).toBe(true);
    expect(isLive(makeGame({ status: 'active' }))).toBe(true);
    expect(isLive(makeGame({ status: 'finished' }))).toBe(false);
    expect(isLive(makeGame({ status: 'cancelled' }))).toBe(false);
  });
});

describe('clock', () => {
  it('counts down to the deadline, clamped at zero', () => {
    const now = Date.parse('2026-12-13T10:00:30Z');
    expect(msLeft('2026-12-13T10:02:00Z', now)).toBe(90_000);
    expect(msLeft('2026-12-13T10:00:00Z', now)).toBe(0);
    expect(msLeft(null, now)).toBeNull();
    expect(msLeft('nonsense', now)).toBeNull();
  });

  it('formats minutes and hours with Western digits', () => {
    expect(formatCountdown(90_000)).toBe('1:30');
    expect(formatCountdown(119_400)).toBe('2:00');
    expect(formatCountdown(0)).toBe('0:00');
    expect(formatCountdown(86_400_000)).toBe('24:00:00');
    expect(formatCountdown(3_725_000)).toBe('1:02:05');
  });

  it('signs rating changes', () => {
    expect(formatDelta(16)).toBe('+16');
    expect(formatDelta(-16)).toBe('-16');
    expect(formatDelta(0)).toBe('0');
  });
});

describe('copy', () => {
  it('words whose turn it is for players and spectators', () => {
    const game = makeGame({ moves: '4', turn: 2 });
    expect(statusText(game, 2)).toBe('دورك');
    expect(statusText(game, 1)).toContain('ليلى');
    expect(statusText(game, null)).toBe('دور ليلى');
    expect(statusText(makeGame({ status: 'waiting', players: { one: { handle: 'Sami', rating: 1200 }, two: null } }), 1)).toContain(
      'بانتظار',
    );
  });

  it('words every end reason', () => {
    const won = makeGame({ status: 'finished', winner: 1, end_reason: 'line' });
    expect(endText(won, 1)).toContain('فزت');
    expect(endText(won, 2)).toContain('خسرت');
    expect(endText(won, null)).toContain('فاز Sami');

    expect(endText(makeGame({ status: 'finished', end_reason: 'draw' }), null)).toContain('تعادل');
    expect(endText(makeGame({ status: 'finished', winner: 2, end_reason: 'resign' }), null)).toBe(
      'استسلم Sami، ففاز ليلى.',
    );
    expect(endText(makeGame({ status: 'finished', winner: 2, end_reason: 'timeout' }), 1)).toContain('انتهى وقتك');
    expect(endText(makeGame({ status: 'finished', end_reason: 'aborted' }), 1)).toContain('التصنيف');
    expect(endText(makeGame({ status: 'cancelled', end_reason: 'expired' }), null)).toContain('الدعوة');
    expect(endText(makeGame({ status: 'cancelled', end_reason: 'cancelled' }), null)).toContain('ألغى');
  });

  it('gives each side its result, with aborted games void', () => {
    const won = makeGame({ status: 'finished', winner: 1, end_reason: 'line' });
    expect(resultFor(won, 1)).toBe('win');
    expect(resultFor(won, 2)).toBe('loss');
    expect(resultFor(makeGame({ status: 'finished', end_reason: 'draw' }), 2)).toBe('draw');
    expect(resultFor(makeGame({ status: 'finished', winner: 1, end_reason: 'aborted' }), 1)).toBe('void');
  });

  it('announces only the moves that were added', () => {
    const before = makeGame({ moves: '4' });
    const after = makeGame({ moves: '453' });
    expect(describeNewMoves(before, after, 1)).toEqual([
      'أسقط ليلى قرصاً في العمود 5.',
      'أسقطتَ قرصاً في العمود 3.',
    ]);
    expect(describeNewMoves(after, after, 1)).toEqual([]);
    expect(describeNewMoves(after, before, 1)).toEqual([]);
  });
});
