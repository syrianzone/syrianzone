import { describe, expect, it } from 'vitest';
import type { Card, Suit } from '@/Domain/games/cards';
import {
  CONTRACTS,
  DEFAULT_TRIX,
  beginDeal,
  chooseContract,
  createGame,
  finishDeal,
  kingOf,
  pass,
  playCard,
  type TrixDeal,
  type TrixGame,
  type TrixOptions,
} from './trix';
import { chooseContractFor, chooseDoubles, choosePlay, doubleForComputers, fit } from './trixAi';

const card = (rank: number, suit: Suit): Card => ({ id: `${suit}${rank}`, rank, suit, faceUp: true });

function avoidDeal(
  contract: TrixDeal['contract'],
  over: Partial<Exclude<TrixDeal, { contract: 'trix' }>> = {},
): TrixDeal {
  return {
    contract,
    round: {
      players: 4,
      hands: [[], [], [], []],
      leader: 0,
      turn: 1,
      trick: [],
      history: [],
      collected: [[], [], [], []],
    },
    asked: [],
    doubled: [],
    phase: 'playing',
    ...over,
  } as TrixDeal;
}

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Every seat plays like the computer, to the end of the deal. */
function playOut(deal: TrixDeal): TrixDeal {
  let d = doubleForComputers(deal);
  let guard = 0;
  while (d.phase !== 'complete' && guard++ < 500) {
    const seat = d.contract === 'trix' ? d.turn : d.round.turn;
    const play = choosePlay(d, seat, DEFAULT_TRIX);
    d = play ? playCard(d, seat, play) : pass(d, seat);
  }
  return d;
}

describe('avoidance play', () => {
  it('ducks under the card that is winning when it can', () => {
    const deal = avoidDeal('tricks', {
      round: {
        players: 4,
        hands: [[], [card(5, 'H'), card(9, 'H')], [], []],
        leader: 0,
        turn: 1,
        trick: [{ seat: 0, card: card(13, 'H') }],
        history: [],
        collected: [[], [], [], []],
      },
    });
    expect(choosePlay(deal, 1, DEFAULT_TRIX)?.id).toBe('H5'); // the lower of two losers
  });

  it('sheds the contract penalty when void', () => {
    const deal = avoidDeal('kingOfHearts', {
      round: {
        players: 4,
        hands: [[], [], [], [card(13, 'H'), card(2, 'S')]],
        leader: 0,
        turn: 3,
        trick: [{ seat: 0, card: card(5, 'D') }],
        history: [],
        collected: [[], [], [], []],
      },
    });
    expect(choosePlay(deal, 3, DEFAULT_TRIX)?.id).toBe('H13');
  });

  it('leaves a winning partner alone in coop', () => {
    const deal = avoidDeal('kingOfHearts', {
      round: {
        players: 4,
        hands: [[], [], [], [card(13, 'H'), card(2, 'S')]],
        leader: 1,
        turn: 3,
        trick: [{ seat: 1, card: card(13, 'D') }], // seat 1 is seat 3's partner
        history: [],
        collected: [[], [], [], []],
      },
    });
    // Would normally dump H13; in coop the partner is winning, so it plays low.
    expect(choosePlay(deal, 3, { teams: true })?.id).toBe('S2');
    expect(choosePlay(deal, 3, DEFAULT_TRIX)?.id).toBe('H13');
  });
});

describe('doubling', () => {
  const asked = (contract: 'kingOfHearts' | 'queens', ...hand: Card[]) =>
    avoidDeal(contract, {
      round: { players: 4, hands: [[], hand, [], []], leader: 0, turn: 0, trick: [], history: [], collected: [[], [], [], []] },
      asked: [1],
      phase: 'doubling',
    });

  it('doubles a card with small ones behind it, and leaves a bare one', () => {
    expect(chooseDoubles(asked('kingOfHearts', card(13, 'H'), card(2, 'H'), card(4, 'H'), card(6, 'H')), 1)).toEqual(['H13']);
    expect(chooseDoubles(asked('kingOfHearts', card(13, 'H'), card(2, 'H'), card(5, 'S'), card(6, 'S'), card(5, 'D'), card(6, 'D'), card(5, 'C'), card(6, 'C')), 1)).toEqual([]);
    expect(chooseDoubles(asked('queens', card(12, 'S'), card(12, 'D'), card(2, 'D'), card(3, 'D'), card(4, 'D'), card(5, 'C'), card(6, 'C'), card(7, 'C')), 1)).toEqual(['D12']);
  });

  it('needs one small card less when another suit is nearly empty', () => {
    const queen = [card(12, 'S'), card(2, 'S'), card(3, 'S')];
    expect(chooseDoubles(asked('queens', ...queen, card(5, 'H'), card(6, 'D'), card(7, 'D'), card(6, 'C'), card(7, 'C')), 1)).toEqual(['S12']);
    expect(chooseDoubles(asked('queens', ...queen, card(5, 'H'), card(6, 'H'), card(6, 'D'), card(7, 'D'), card(6, 'C'), card(7, 'C')), 1)).toEqual([]);
  });

  it('leaves the reader to say what they double', () => {
    const hands = [[card(12, 'S')], [card(12, 'H')], [card(12, 'D')], [card(12, 'C')]];
    const deal = avoidDeal('queens', {
      round: { players: 4, hands, leader: 0, turn: 0, trick: [], history: [], collected: [[], [], [], []] },
      asked: [0, 1, 2, 3],
      phase: 'doubling',
    });
    expect(doubleForComputers(deal, 0)).toMatchObject({ asked: [0], phase: 'doubling' });
    expect(doubleForComputers(deal)).toMatchObject({ asked: [], phase: 'playing' });
  });
});

describe('the trix contract', () => {
  it('lays the only legal card, and passes when stuck', () => {
    const deal: TrixDeal = {
      contract: 'trix',
      hands: [[card(11, 'S'), card(2, 'H')], [], [], []],
      layout: { runs: {}, laid: {} },
      turn: 0,
      out: [],
      phase: 'playing',
    };
    expect(choosePlay(deal, 0, DEFAULT_TRIX)?.id).toBe('S11');

    const stuck: TrixDeal = { ...deal, hands: [[card(2, 'H')], [], [], []] };
    expect(choosePlay(stuck, 0, DEFAULT_TRIX)).toBeNull();
  });
});

describe('choosing a contract', () => {
  it('prefers the contract a hand avoids the penalties of', () => {
    const clean = [card(2, 'S'), card(3, 'S'), card(4, 'S')];
    const dirty = [card(12, 'S'), card(12, 'H'), card(13, 'S')];
    expect(fit(clean, 'queens')).toBeGreaterThan(fit(dirty, 'queens'));

    const chosen = chooseContractFor([clean, dirty, clean, dirty], 0, ['queens', 'diamonds', 'tricks', 'kingOfHearts', 'trix']);
    expect(['queens', 'diamonds', 'tricks', 'kingOfHearts', 'trix']).toContain(chosen);
  });

  it('does not open every kingdom with the same contract', () => {
    const random = seeded(41);
    const opened = Array.from({ length: 400 }, () => {
      const game = beginDeal(createGame(DEFAULT_TRIX, random), random);
      return chooseContractFor(game.hands!, kingOf(game), game.remaining);
    });
    for (const contract of CONTRACTS) {
      const share = opened.filter((name) => name === contract).length / opened.length;
      expect(share, contract).toBeGreaterThan(0.01);
      expect(share, contract).toBeLessThan(0.6);
    }
  });

  it('opens a kingdom with التركس only on a hand without a two or a three', () => {
    const random = seeded(17);
    for (let i = 0; i < 400; i++) {
      const game = beginDeal(createGame(DEFAULT_TRIX, random), random);
      const hand = game.hands![kingOf(game)];
      if (hand.some((c) => c.rank === 2 || c.rank === 3)) expect(chooseContractFor(game.hands!, kingOf(game), CONTRACTS)).not.toBe('trix');
    }
    // One small card: it waits while everything is still to name, and is the best of what is left after.
    const one = [9, 10, 11, 12, 13].flatMap((rank) => [card(rank, 'S'), card(rank, 'D')]).concat([card(3, 'C'), card(12, 'C'), card(12, 'H')]);
    expect(chooseContractFor([one], 0, CONTRACTS)).not.toBe('trix');
    expect(chooseContractFor([one], 0, CONTRACTS.filter((name) => name !== 'tricks'))).toBe('trix');
  });

  it('keeps التركس for a hand without small cards, and names اللطوش on a hand full of them', () => {
    const middle = [9, 10, 11, 12, 13].flatMap((rank) => [card(rank, 'S'), card(rank, 'D')]).concat([card(8, 'C'), card(9, 'C'), card(10, 'C')]);
    const small = [2, 3, 4, 5].flatMap((rank) => [card(rank, 'S'), card(rank, 'H'), card(rank, 'C')]).concat(card(6, 'D'));
    expect(chooseContractFor([middle], 0, CONTRACTS)).toBe('trix');
    expect(chooseContractFor([small], 0, CONTRACTS)).toBe('tricks');
  });

  it('is worth something to be the king', () => {
    const random = seeded(7);
    let earned = 0;
    for (let i = 0; i < 120; i++) {
      let game = createGame(DEFAULT_TRIX, random);
      const king = kingOf(game);
      while (game.kingdom === 0) {
        game = beginDeal(game, random);
        game = chooseContract(game, chooseContractFor(game.hands!, king, game.remaining));
        game = finishDeal({ ...game, deal: playOut(game.deal!) });
      }
      earned += game.scores[king];
    }
    expect(earned / 120).toBeGreaterThan(20);
  });
});

describe('a whole session', () => {
  function session(seed: number, options: TrixOptions = DEFAULT_TRIX): TrixGame {
    let game = createGame(options, seeded(seed));
    let guard = 0;
    while (!game.complete && guard++ < 40) {
      game = beginDeal(game, seeded(seed * 7919 + guard));
      const contract = chooseContractFor(game.hands!, kingOf(game), game.remaining);
      game = chooseContract(game, contract);
      game = finishDeal({ ...game, deal: playOut(game.deal!) });
    }
    return game;
  }

  it('plays all twenty deals and sums to zero', () => {
    for (const seed of [1, 2, 3]) {
      const game = session(seed);
      expect(game.complete).toBe(true);
      expect(game.history).toHaveLength(20); // four kingdoms of five
      // Every contract totals a fixed amount that cancels across a kingdom.
      expect(game.scores.reduce((a, b) => a + b, 0)).toBe(0);
    }
  });

  it('runs in coop without breaking the same invariants', () => {
    const game = session(5, { teams: true });
    expect(game.complete).toBe(true);
    expect(game.scores.reduce((a, b) => a + b, 0)).toBe(0);
  });
});
