import { describe, expect, it } from 'vitest';
import type { Card, Suit } from '@/Domain/games/cards';
import {
  CONTRACTS,
  DEFAULT_TRIX,
  beginDeal,
  canDouble,
  chooseContract,
  contractsOf,
  createDeal,
  createGame,
  doublable,
  doubleCards,
  finishDeal,
  kingOf,
  legalPlays,
  pass,
  playCard,
  scoreDeal,
  trickCost,
  type TrixDeal,
} from './trix';

const card = (id: string): Card => ({ id, suit: id[0] as Suit, rank: Number(id.slice(1)), faceUp: true });
const cards = (ids: string): Card[] => ids.split(' ').map(card);

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

/** One trick with these cards, led by seat 0, after these doubles. */
function trick(ids: string, doubled: { seat: number; card: string }[] = []): TrixDeal {
  const start = createDeal('complex', 0, seeded(3)) as Exclude<TrixDeal, { contract: 'trix' }>;
  const played = cards(ids);
  // A second card each, so the deal does not end with this trick.
  const spare = cards('C2 C3 C4 C5');
  const deal: TrixDeal = { ...start, asked: [], doubled, phase: 'playing', round: { ...start.round, hands: played.map((one, seat) => [one, spare[seat]]) } };
  return played.reduce<TrixDeal>((now, one, seat) => playCard(now, seat, one), deal);
}

/** Anything legal, to the end. */
function playOut(deal: TrixDeal, random: () => number): TrixDeal {
  let now = deal;
  while (now.phase === 'doubling') now = doubleCards(now, now.asked[0], doublable(now, now.asked[0]).filter(() => random() < 0.5).map(({ id }) => id));
  while (now.phase === 'playing') {
    const seat = now.contract === 'trix' ? now.turn : now.round.turn;
    const legal = legalPlays(now, seat);
    now = legal.length > 0 ? playCard(now, seat, legal[Math.floor(random() * legal.length)]) : pass(now, seat);
  }
  return now;
}

describe('الكومبلكس', () => {
  it('charges a trick for everything in it at once', () => {
    expect(scoreDeal(trick('S1 S3 S4 S5'))).toEqual([-15, 0, 0, 0]);
    // The king and three queens, one of them a diamond: the dearest trick there is.
    expect(scoreDeal(trick('H1 H13 D12 S12'))).toEqual([-15 - 75 - 35 - 25, 0, 0, 0]);
    expect(scoreDeal(trick('D5 D9 D2 H4'))).toEqual([0, -45, 0, 0]);
  });

  it('doubles only what the card itself is worth', () => {
    // The queen of diamonds costs 35; her double adds the queen's 25, not the diamond's 10.
    expect(scoreDeal(trick('D1 D12 D3 D4', [{ seat: 1, card: 'D12' }]))).toEqual([-15 - 40 - 25 - 25, 25, 0, 0]);
    expect(scoreDeal(trick('H2 H13 H3 H4', [{ seat: 1, card: 'H13' }]))).toEqual([75, -15 - 150, 0, 0]);
    // Led and taken by whoever doubled it: the plain value.
    expect(scoreDeal(trick('H13 H2 H3 H4', [{ seat: 0, card: 'H13' }]))).toEqual([-90, 0, 0, 0]);
  });

  it('asks once about the king and the queens together', () => {
    expect(cards('H13 S12 D12 S13 D5').map((one) => canDouble(one, 'complex'))).toEqual([true, true, true, false, false]);
    const deal = createDeal('complex', 0, seeded(5));
    expect(deal.phase).toBe('doubling');
  });

  it('lets hearts be led, and never stops before the thirteenth trick', () => {
    const random = seeded(9);
    for (let i = 0; i < 40; i++) {
      const start = createDeal('complex', i % 4, random);
      const open = { ...start, phase: 'playing', asked: [] } as TrixDeal;
      expect(legalPlays(open, i % 4)).toHaveLength(13);
      const deal = playOut(start, random);
      expect(deal.contract === 'complex' && deal.round.history.length).toBe(13);
      expect(scoreDeal(deal).reduce((sum, points) => sum + points, 0)).toBe(-500);
    }
  });

  it('says what the running trick costs whoever is taking it', () => {
    expect(trickCost([], [])).toBe(0);
    expect(trickCost([{ seat: 0, card: card('S5') }], [])).toBe(-15);
    const plays = cards('H4 H13 S12').map((one, seat) => ({ seat, card: one }));
    expect(trickCost(plays, [])).toBe(-115);
    expect(trickCost(plays, [{ seat: 2, card: 'S12' }])).toBe(-140);
    // The king's own holder is taking it on somebody else's lead: twice.
    expect(trickCost(plays, [{ seat: 1, card: 'H13' }])).toBe(-190);
    // On their own lead: once.
    expect(trickCost([{ seat: 1, card: card('H13') }], [{ seat: 1, card: 'H13' }])).toBe(-90);
  });
});

describe('a match of تركس كومبلكس', () => {
  it('is four kingdoms of two deals, and each kingdom adds up to nothing', () => {
    const random = seeded(12);
    let game = createGame({ teams: false, complex: true }, random);
    expect(game.remaining).toEqual(['complex', 'trix']);
    const kings: number[] = [];
    while (!game.complete) {
      game = beginDeal(game, random);
      kings.push(kingOf(game));
      game = chooseContract(game, game.remaining[Math.floor(random() * game.remaining.length)]);
      game = finishDeal({ ...game, deal: playOut(game.deal!, random) });
      if (game.remaining.length !== 1) expect(game.scores.reduce((sum, points) => sum + points, 0)).toBe(0);
    }
    expect(game.history).toHaveLength(8);
    expect(kings.map((king) => (king - kings[0] + 4) % 4)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
  });

  it('leaves the classic match as it was', () => {
    expect(contractsOf(DEFAULT_TRIX)).toEqual(CONTRACTS);
    expect(CONTRACTS).not.toContain('complex');
    expect(() => chooseContract(beginDeal(createGame(DEFAULT_TRIX)), 'complex')).toThrow('not available');
  });
});
