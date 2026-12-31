import { describe, expect, it } from 'vitest';
import type { ChessGame } from '@/Domain/chess/types';
import { clockAt, clockSkew, endText, firstMoveLeft, formatClock, nameOf, resultFor, sideOf, statusText } from './chessOnline';

const game = (overrides: Partial<ChessGame> = {}): ChessGame => ({
  code: 'abcd1234',
  status: 'active',
  pace: 'blitz',
  initial_seconds: 300,
  increment_seconds: 3,
  moves: ['e2e4', 'e7e5'],
  fen: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
  turn: 'w',
  players: { white: { handle: 'Sami', rating: 1200 }, black: { handle: 'ليلى', rating: 1250 } },
  creator: 'w',
  winner: null,
  end_reason: null,
  draw_offer: null,
  clock: { white_ms: 290_000, black_ms: 280_000, running: 'w' },
  turn_deadline_at: '2026-12-14T10:04:50.000Z',
  rated: false,
  rating_change: null,
  created_at: '2026-12-14T10:00:00Z',
  updated_at: '2026-12-14T10:00:00Z',
  server_now: '2026-12-14T10:00:00.000Z',
  version: 4,
  ...overrides,
});

describe('chess online helpers', () => {
  it('finds the viewer side by handle, without regard to case', () => {
    expect(sideOf(game(), 'sami')).toBe('w');
    expect(sideOf(game(), 'ليلى')).toBe('b');
    expect(sideOf(game(), 'other')).toBeNull();
    expect(nameOf(game({ players: { white: null, black: null } }), 'b')).toBe('الأسود');
  });

  it('runs only the side to move, corrected by the clock skew', () => {
    const g = game();
    const receivedAt = Date.parse('2026-12-14T10:00:01.000Z');
    const skew = clockSkew(g, receivedAt);
    expect(skew).toBe(-1000);
    // Ten seconds after the server's answer the white bank is 290 s - 10 s.
    const now = receivedAt + 10_000;
    expect(clockAt(g, now, skew)).toEqual({ w: 280_000, b: 280_000 });
    expect(clockAt(game({ status: 'finished' }), now, skew)).toEqual({ w: 290_000, b: 280_000 });
    expect(clockAt(g, now + 10 * 60_000, skew).w).toBe(0);
  });

  it('counts the first move separately from the banks', () => {
    const g = game({ moves: [], clock: { white_ms: 300_000, black_ms: 300_000, running: null }, turn_deadline_at: '2026-12-14T10:01:00.000Z' });
    expect(firstMoveLeft(g, Date.parse('2026-12-14T10:00:20.000Z'), 0)).toBe(40_000);
    expect(firstMoveLeft(game(), 0, 0)).toBeNull();
  });

  it('formats clocks with tenths in the last twenty seconds', () => {
    expect(formatClock(300_000)).toBe('5:00');
    expect(formatClock(61_200)).toBe('1:02');
    expect(formatClock(19_950)).toBe('0:19.9');
    expect(formatClock(0)).toBe('0:00.0');
    expect(formatClock(3_600_000)).toBe('1:00:00');
  });

  it('words the status and the endings for players and spectators', () => {
    expect(statusText(game(), 'w')).toBe('دورك');
    expect(statusText(game(), 'b')).toContain('Sami');
    expect(statusText(game({ status: 'waiting', creator: 'b' }), 'b')).toContain('بانتظار خصم');

    const mate = game({ status: 'finished', winner: 'b', end_reason: 'checkmate' });
    expect(endText(mate, 'b')).toMatch(/^فزت!/);
    expect(endText(mate, 'w')).toMatch(/^خسرت\./);
    expect(endText(mate, null)).toContain('ليلى');
    expect(endText(game({ status: 'finished', winner: 'w', end_reason: 'resign' }), 'b')).toBe('استسلمتَ، فخسرت المباراة.');
    expect(endText(game({ status: 'finished', end_reason: 'timeout_insufficient' }), null)).toContain('تعادل');
    expect(endText(game({ status: 'finished', end_reason: 'agreement' }), 'w')).toBe('تعادل بالاتفاق.');
  });

  it('gives each side its result', () => {
    expect(resultFor(game({ status: 'finished', winner: 'w', end_reason: 'timeout' }), 'w')).toBe('win');
    expect(resultFor(game({ status: 'finished', winner: 'w', end_reason: 'timeout' }), 'b')).toBe('loss');
    expect(resultFor(game({ status: 'finished', end_reason: 'stalemate' }), 'b')).toBe('draw');
    expect(resultFor(game({ status: 'finished', end_reason: 'aborted' }), 'b')).toBe('void');
  });
});
