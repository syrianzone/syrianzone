import { describe, expect, it } from 'vitest';
import type { CardTable, TarneebView } from '@/Domain/cards/types';
import { cardOf, describeChange, doublesText, endText, screenPosition, seatAt, sortHand, statusText, tarneebTotals, unitName, unitOf } from './cardOnline';

const base = (over: Partial<CardTable> = {}): CardTable => ({
  code: 'abcd1234',
  game: 'trix',
  status: 'active',
  teams: false,
  creator_seat: 0,
  seats: [
    { seat: 0, player: { handle: 'sami', rating: 1200 }, bot: false, away: false },
    { seat: 1, player: null, bot: true, away: false },
    { seat: 2, player: { handle: 'rana', rating: 1200 }, bot: false, away: false },
    { seat: 3, player: null, bot: true, away: false },
  ],
  rated: true,
  result: null,
  rating_changes: null,
  end_reason: null,
  expires_at: null,
  created_at: '',
  updated_at: '',
  version: 1,
  step: 0,
  my_seat: 0,
  hand: [],
  legal: null,
  state: null,
  turn: 0,
  deadline_at: null,
  next_at: null,
  server_now: '',
  ...over,
});

describe('card online helpers', () => {
  it('reads card ids', () => {
    expect(cardOf('H13')).toEqual({ id: 'H13', suit: 'H', rank: 13, faceUp: true });
    expect(cardOf('S1').rank).toBe(1);
  });

  it('sorts a hand by suit, high first in tarneeb and low first in trix', () => {
    expect(sortHand('tarneeb', ['H2', 'S1', 'H1', 'S10']).map((c) => c.id)).toEqual(['S1', 'S10', 'H1', 'H2']);
    expect(sortHand('trix', ['H2', 'S1', 'H1', 'S10']).map((c) => c.id)).toEqual(['S10', 'S1', 'H2', 'H1']);
  });

  it('puts the viewer at the bottom, the next seat on the right and the partner on top', () => {
    expect([0, 1, 2, 3].map((seat) => screenPosition(seat, 2))).toEqual([2, 3, 0, 1]);
    for (const me of [null, 0, 1, 2, 3]) {
      for (const position of [0, 1, 2, 3]) expect(screenPosition(seatAt(position, me), me)).toBe(position);
    }
  });

  it('names units, and the computer player in a seat', () => {
    const teams = base({ teams: true });
    expect(unitOf(teams, 3)).toBe(1);
    expect(unitName(teams, 0)).toBe('sami و rana');
    expect(unitName(base(), 1)).toBe('هادي');
    expect(unitName(teams, 1)).toBe('هادي ونور');
  });

  it('words the turn and the end for the viewer', () => {
    expect(statusText(base())).toBe('دورك');
    expect(statusText(base({ turn: 1 }))).toBe('دور هادي…');
    expect(statusText(base({ seats: base().seats.map((s) => (s.seat === 0 ? { ...s, away: true } : s)) }))).toContain('الحاسوب يلعب عنك');
    expect(endText(base({ status: 'finished', end_reason: 'complete', result: { totals: [50, 0, -20, 0], winner: 0 } }))).toBe('فزت!');
    expect(endText(base({ status: 'finished', end_reason: 'complete', result: { totals: [0, 0, 50, 0], winner: 2 } }))).toBe('الفوز لـ rana.');
    expect(endText(base({ status: 'finished', end_reason: 'abandoned' }))).toContain('دون نتيجة');
  });

  it('announces the other seats\' cards, never the viewer\'s own', () => {
    const deal = { contract: 'queens' as const, phase: 'playing' as const, turn: 2, trick: [{ seat: 0, card: 'S2' }], last_trick: null, taken: [0, 0, 0, 0], doubled: [], laid: {}, out: [], points: [0, 0, 0, 0] };
    const view = { teams: false, kingdom: 0, king: 0, scores: [0, 0, 0, 0], remaining: [], choosing: false, history: [], deal, hand_sizes: [12, 13, 13, 13], last_deal: null };
    const prev = base({ state: view, turn: 1 });
    const next = base({ version: 2, state: { ...view, deal: { ...deal, trick: [...deal.trick, { seat: 1, card: 'S5' }] } }, turn: 2 });
    expect(describeChange(prev, next)).toBe('هادي: 5 بستوني (♠)');
  });

  it('keeps the doubling secret until all have said, then tells whose cards count twice', () => {
    const asked = { contract: 'queens' as const, phase: 'doubling' as const, turn: 0, trick: [], last_trick: null, taken: [0, 0, 0, 0], doubled: [], laid: {}, out: [], points: [0, 0, 0, 0] };
    const view = { teams: false, kingdom: 0, king: 0, scores: [0, 0, 0, 0], remaining: [], choosing: false, history: [], deal: asked, hand_sizes: [13, 13, 13, 13], last_deal: null };
    const legal = { cards: [], doubles: ['S12'], bids: [], contracts: [], pass: false, trump: false, roll: false, moves: [] };
    const named = base({ state: { ...view, deal: null, choosing: true }, turn: 0 });
    const waiting = base({ version: 2, state: view, turn: null });
    expect(statusText(waiting)).toBe('التدبيل…');
    expect(describeChange(named, waiting)).toBe('الطلب البنات، الملك sami');
    const mine = base({ version: 2, state: view, turn: null, legal });
    expect(describeChange(named, mine)).toBe('الطلب البنات، الملك sami، دبل؟ Q بستوني (♠)');
    expect(describeChange(mine, waiting)).toBe('');
    const doubled = [{ seat: 0, card: 'S12', held: true }, { seat: 1, card: 'H12', held: true }];
    const shown = base({ version: 3, state: { ...view, deal: { ...asked, phase: 'playing', doubled } }, turn: 0 });
    expect(describeChange(mine, shown)).toBe('دبلك: Q بستوني (♠)، دبل هادي: Q كبة (♥)، دورك');
    expect(doublesText([])).toBe('بلا دبل');
  });
});

describe('the totals of a tarneeb table', () => {
  const view = (over: Partial<TarneebView['round']>) =>
    ({ match: { scores: [12, 5] }, round: { declarer: 0, high_bid: 9, tricks: [7, 6], ...over } }) as unknown as TarneebView;

  it('count the round on show, which the server adds only when it deals the next', () => {
    expect(tarneebTotals(view({}), true)).toEqual([3, 11]);
    expect(tarneebTotals(view({}), false)).toEqual([12, 5]);
  });

  it('stay as they were when everybody passed', () => {
    expect(tarneebTotals(view({ declarer: null, high_bid: null, tricks: [0, 0] }), true)).toEqual([12, 5]);
  });
});
