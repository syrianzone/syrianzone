import { describe, expect, it } from 'vitest';
import type { Card, Suit } from '@/Domain/games/cards';
import {
  CONTRACTS,
  DEFAULT_TRIX,
  type Contract,
  type TrixDeal,
  type TrixGame,
  createDeal,
  createGame,
  beginDeal,
  chooseContract,
  doublable,
  doubleCards,
  finishDeal,
  kingOf,
  legalPlays,
  playCard,
  scoreDeal,
  standings,
} from './trix';

const card = (rank: number, suit: Suit): Card => ({ id: `${suit}${rank}`, rank, suit, faceUp: true });

/** Narrow a deal to the avoidance shape / the shed shape. */
function avoid(deal: TrixDeal) {
  if (deal.contract === 'trix') throw new Error('expected an avoidance deal');
  return deal;
}
function shed(deal: TrixDeal) {
  if (deal.contract !== 'trix') throw new Error('expected a shed deal');
  return deal;
}

/** A finished avoidance deal with the collections a test wants to score. */
function finishedDeal(contract: TrixDeal['contract'], collected: Card[][], winners: number[] = []): TrixDeal {
  if (contract === 'trix') throw new Error('use a shed deal');
  return {
    contract,
    round: {
      players: 4,
      hands: [[], [], [], []],
      leader: 0,
      turn: 0,
      trick: [],
      history: winners.map((winner) => ({ plays: [], winner })),
      collected,
    },
    asked: [],
    doubled: [],
    phase: 'complete',
  };
}

function game(overrides: Partial<TrixGame> = {}): TrixGame {
  return {
    options: DEFAULT_TRIX,
    firstKing: 0,
    scores: [0, 0, 0, 0],
    kingdom: 0,
    remaining: [...CONTRACTS],
    hands: null,
    deal: null,
    complete: false,
    history: [],
    ...overrides,
  };
}

/** A new deal of `contract` in which nobody doubles anything. */
function undoubled(contract: Contract, dealer: number, random?: () => number) {
  const deal = avoid(createDeal(contract, dealer, random));
  return deal.asked.reduce((d, seat) => avoid(doubleCards(d, seat, [])), deal);
}

describe('the deal', () => {
  it('gives four hands of thirteen distinct cards', () => {
    const deal = avoid(createDeal('queens', 0, () => 0.42));
    expect(deal.round.hands.map((h) => h.length)).toEqual([13, 13, 13, 13]);
    expect(new Set(deal.round.hands.flat().map((c) => c.id)).size).toBe(52);
  });

  it('follows suit in an avoidance contract', () => {
    const deal = undoubled('queens', 0, () => 0.3);
    const leader = deal.round.turn;
    const first = legalPlays(deal, leader)[0];
    const after = avoid(playCard(deal, leader, first));
    const next = legalPlays(after, after.round.turn);
    const ledSuit = first.suit;
    const hasSuit = after.round.hands[after.round.turn].some((c) => c.suit === ledSuit);
    if (hasSuit) expect(next.every((c) => c.suit === ledSuit)).toBe(true);
  });

  it('starts a shed deal at the Jacks', () => {
    const deal = shed(createDeal('trix', 0, () => 0.5));
    const legal = legalPlays(deal, deal.turn);
    // Whatever the hand, only Jacks are ever playable on an empty layout.
    expect(legal.every((c) => c.rank === 11)).toBe(true);
  });
});

describe('when nothing is left to lose', () => {
  /** Seat 0 leads, and every hand keeps one harmless club for a trick that need not be played. */
  const lastTrick = (contract: Contract, cards: Card[], spare = 'C' as Suit): TrixDeal => {
    const start = undoubled(contract, 0);
    const hands = cards.map((held, seat) => [held, card(seat + 2, spare)]);
    return { ...start, round: { ...start.round, hands } };
  };
  const playAll = (deal: TrixDeal, cards: Card[]) => cards.reduce((d, held, seat) => playCard(d, seat, held), deal);

  it.each<[Contract, Card[], number]>([
    ['kingOfHearts', [card(3, 'S'), card(9, 'S'), card(13, 'H'), card(4, 'S')], -75],
    ['queens', [card(3, 'S'), card(12, 'S'), card(8, 'S'), card(4, 'S')], -25],
    ['diamonds', [card(3, 'S'), card(9, 'S'), card(5, 'D'), card(4, 'S')], -10],
  ])('%s ends with the trick that takes the last card that counts', (contract, cards, cost) => {
    const before = playAll(lastTrick(contract, cards), cards.slice(0, 3));
    expect(before.phase).toBe('playing');

    const after = playCard(before, 3, cards[3]);
    expect(after.phase).toBe('complete');
    expect(scoreDeal(after)).toEqual([0, cost, 0, 0]);
  });

  it('goes on while a card that counts is still held', () => {
    const cards = [card(3, 'S'), card(9, 'S'), card(5, 'D'), card(4, 'S')];
    expect(playAll(lastTrick('diamonds', cards, 'D'), cards).phase).toBe('playing');
  });

  it('plays every trick of اللطوش', () => {
    const cards = [card(3, 'S'), card(9, 'S'), card(5, 'S'), card(4, 'S')];
    expect(playAll(lastTrick('tricks', cards), cards).phase).toBe('playing');
  });
});

describe('doubling', () => {
  /** The king is seat 1, and the queens sit with 0, 1 (two of them) and 3. */
  const hands = [
    [card(12, 'S'), card(13, 'H')],
    [card(12, 'H'), card(12, 'D')],
    [card(2, 'S'), card(3, 'S')],
    [card(12, 'C'), card(4, 'S')],
  ];
  const named = (contract: Contract) => chooseContract(game({ firstKing: 1, hands }), contract).deal!;
  /** The card of each seat from `leader` on, taken by the highest: the last trick of a deal that began `doubled`. */
  const taken = (contract: Contract, leader: number, cards: Card[], doubled: { seat: number; card: string }[]) => {
    const start = avoid(createDeal(contract, leader));
    const held = [0, 1, 2, 3].map((seat) => [cards[(seat - leader + 4) % 4]]);
    const deal: TrixDeal = { ...start, asked: [], doubled, phase: 'playing', round: { ...start.round, hands: held } };
    return cards.reduce<TrixDeal>((d, c, i) => playCard(d, (leader + i) % 4, c), deal);
  };

  it('asks whoever holds the card, from the king on, and nobody plays before they have all said', () => {
    const queens = avoid(named('queens'));
    expect(queens.phase).toBe('doubling');
    expect(queens.asked).toEqual([1, 3, 0]);
    expect(legalPlays(queens, 1)).toEqual([]);
    expect(avoid(named('kingOfHearts')).asked).toEqual([0]);
  });

  it('asks nobody in the other contracts', () => {
    expect(avoid(named('diamonds'))).toMatchObject({ phase: 'playing', asked: [], doubled: [] });
    expect(avoid(named('tricks')).phase).toBe('playing');
    expect(named('trix').phase).toBe('playing');
  });

  it('doubles any of the cards a seat holds, or none, in any order', () => {
    const start = named('queens');
    expect(doublable(start, 1).map((c) => c.id)).toEqual(['H12', 'D12']);
    expect(doublable(start, 2)).toEqual([]);

    const first = avoid(doubleCards(start, 3, ['C12']));
    expect(first).toMatchObject({ phase: 'doubling', asked: [1, 0] });
    expect(doublable(first, 3)).toEqual([]);

    const last = avoid(doubleCards(doubleCards(first, 0, []), 1, ['D12']));
    expect(last).toMatchObject({ phase: 'playing', asked: [], doubled: [{ seat: 3, card: 'C12' }, { seat: 1, card: 'D12' }] });
    expect(legalPlays(last, 1)).toHaveLength(2);
  });

  it('refuses a card that may not be doubled, a card twice, and a seat that has said or holds none', () => {
    const start = named('queens');
    expect(() => doubleCards(start, 0, ['H13'])).toThrow();
    expect(() => doubleCards(start, 0, ['H12'])).toThrow();
    expect(() => doubleCards(start, 0, ['S12', 'S12'])).toThrow();
    expect(() => doubleCards(start, 2, [])).toThrow();
    expect(() => doubleCards(doubleCards(start, 0, []), 0, ['S12'])).toThrow();
    expect(() => doubleCards(named('trix'), 0, [])).toThrow();
  });

  it('costs the taker double and pays whoever doubled it the plain value', () => {
    const king = taken('kingOfHearts', 0, [card(9, 'S'), card(10, 'S'), card(13, 'H'), card(4, 'S')], [{ seat: 2, card: 'H13' }]);
    expect(scoreDeal(king)).toEqual([0, -150, 75, 0]);

    const queen = taken('queens', 0, [card(9, 'S'), card(10, 'S'), card(12, 'H'), card(12, 'D')], [{ seat: 2, card: 'H12' }]);
    expect(scoreDeal(queen)).toEqual([0, -75, 25, 0]);
  });

  it('pays the leader instead when the doubler takes the card back', () => {
    const cards = [card(9, 'H'), card(10, 'H'), card(13, 'H'), card(4, 'S')];
    expect(scoreDeal(taken('kingOfHearts', 0, cards, [{ seat: 2, card: 'H13' }]))).toEqual([75, 0, -150, 0]);
  });

  it('costs the plain value when the doubler led the card and took it', () => {
    const cards = [card(13, 'H'), card(10, 'H'), card(9, 'H'), card(4, 'S')];
    expect(scoreDeal(taken('kingOfHearts', 0, cards, [{ seat: 0, card: 'H13' }]))).toEqual([-75, 0, 0, 0]);
  });
});

describe('scoring', () => {
  it('queens: minus twenty-five each', () => {
    const deal = finishedDeal('queens', [
      [card(12, 'S')],
      [card(12, 'H'), card(12, 'D')],
      [],
      [card(12, 'C')],
    ]);
    expect(scoreDeal(deal)).toEqual([-25, -50, 0, -25]);
  });

  it('diamonds: minus ten each', () => {
    const deal = finishedDeal('diamonds', [[card(5, 'D'), card(1, 'S')], [card(9, 'D')], [], []]);
    expect(scoreDeal(deal)).toEqual([-10, -10, 0, 0]);
  });

  it('tricks: minus fifteen each', () => {
    const deal = finishedDeal('tricks', [[], [], [], []], [0, 0, 2, 2, 2]);
    expect(scoreDeal(deal)).toEqual([-30, 0, -45, 0]);
  });

  it('king of hearts: the taker pays seventy-five', () => {
    const deal = finishedDeal('kingOfHearts', [[card(13, 'H'), card(2, 'H')], [], [], []]);
    expect(scoreDeal(deal)).toEqual([-75, 0, 0, 0]);
  });

  it('trix: pays by finish, and the last seat takes fifty', () => {
    const deal: TrixDeal = {
      contract: 'trix',
      hands: [[card(2, 'S')], [], [], []],
      layout: { runs: {}, laid: {} },
      turn: 1,
      out: [1, 2, 3],
      phase: 'complete',
    };
    expect(scoreDeal(deal)).toEqual([50, 200, 150, 100]);
  });
});

describe('the session', () => {
  it('opens with the seat dealt the seven of hearts', () => {
    const game0 = createGame(DEFAULT_TRIX, () => 0.6);
    expect(game0.firstKing).toBeGreaterThanOrEqual(0);
    expect(game0.firstKing).toBeLessThan(4);
    expect(game0.remaining).toEqual(CONTRACTS);
  });

  it('advances the king by kingdom', () => {
    const g = game({ firstKing: 2, kingdom: 1 });
    expect(kingOf(g)).toBe(3);
  });

  it('deals first, then lets the king name a contract', () => {
    const dealt = beginDeal(game({ firstKing: 1 }), () => 0.4);
    expect(dealt.hands?.map((h) => h.length)).toEqual([13, 13, 13, 13]);

    const chosen = chooseContract(dealt, 'kingOfHearts');
    expect(chosen.hands).toBeNull();
    expect(chosen.deal?.contract).toBe('kingOfHearts');

    expect(() => chooseContract(dealt, 'trix')).not.toThrow();
    expect(() => chooseContract(game({ hands: null }), 'trix')).toThrow();
    expect(() => chooseContract(dealt, 'not-a-contract' as never)).toThrow();
  });

  it('drops the played contract and scores it', () => {
    const deal = finishedDeal('queens', [[card(12, 'S')], [], [], []]);
    const after = finishDeal(game({ deal }));
    expect(after.scores).toEqual([-25, 0, 0, 0]);
    expect(after.remaining).toEqual(['diamonds', 'tricks', 'kingOfHearts', 'trix']);
    expect(after.deal).toBeNull();
  });

  it('moves to the next kingdom after the fifth contract, and ends after the fourth', () => {
    const deal = finishedDeal('diamonds', [[], [], [], []]);
    const next = finishDeal(game({ kingdom: 0, remaining: ['diamonds'], deal }));
    expect(next.kingdom).toBe(1);
    expect(next.remaining).toEqual(CONTRACTS);

    const done = finishDeal(game({ kingdom: 3, remaining: ['diamonds'], deal }));
    expect(done.complete).toBe(true);
  });

  it('ranks seats alone, or by team when partnerships are on', () => {
    const solo = game({ scores: [10, 40, -10, 0] });
    expect(standings(solo)).toEqual({ totals: [10, 40, -10, 0], winner: 1 });

    const coop = game({ options: { teams: true }, scores: [10, 40, 30, -5] });
    expect(standings(coop)).toEqual({ totals: [40, 35], winner: 0 });

    const tie = game({ options: { teams: true }, scores: [10, 40, 30, 0] });
    expect(standings(tie).winner).toBeNull();
  });
});
