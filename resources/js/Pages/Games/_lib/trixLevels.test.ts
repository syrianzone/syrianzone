import { describe, expect, it } from 'vitest';
import type { Card } from '@/Domain/games/cards';
import type { Level } from './levels';
import { beginDeal, chooseContract, createDeal, createGame, doublable, doubleCards, isPenalty, legalPlays, pass, playCard, scoreDeal, type Contract, type TrixDeal, type TrixOptions } from './trix';
import { chooseContractFor, choosePlay, doubleForComputers } from './trixAi';
import { contractAt, doubleAt, playAt } from './trixLevels';
import { trickWinner } from './cardGames/trick';

const ALONE: TrixOptions = { teams: false };
const PAIRS: TrixOptions = { teams: true };

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

const turnOf = (deal: TrixDeal): number => (deal.contract === 'trix' ? deal.turn : deal.round.turn);
const handsOf = (deal: TrixDeal): Card[][] => (deal.contract === 'trix' ? deal.hands : deal.round.hands);

/** What seat 0 gets out of a deal at this level, everyone else at the middle one. */
function brought(level: Level, start: TrixDeal, random: () => number): number {
  let deal = start;
  while (deal.phase === 'playing') {
    const seat = turnOf(deal);
    const card = playAt(seat === 0 ? level : 'medium', deal, seat, ALONE, random);
    deal = card ? playCard(deal, seat, card) : pass(deal, seat);
  }
  return scoreDeal(deal)[0];
}

describe('the three levels of تركس', () => {
  it('has today’s players in the middle', () => {
    const random = seeded(3);
    for (const contract of ['queens', 'trix', 'complex'] as Contract[]) {
      const deal = doubleForComputers(createDeal(contract, 2, random));
      expect(playAt('medium', deal, 2, PAIRS)).toEqual(choosePlay(deal, 2, PAIRS));
    }
    const game = beginDeal(createGame(ALONE, random), random);
    expect(contractAt('medium', game)).toBe(chooseContractFor(game.hands!, game.firstKing, game.remaining));
  });

  it('plays better the higher it is, on the same cards', () => {
    const random = seeded(17);
    const sum: Record<Level, number> = { easy: 0, medium: 0, hard: 0 };
    for (let i = 0; i < 160; i++) {
      const deal = doubleForComputers(createDeal(i % 2 === 0 ? 'complex' : 'tricks', i % 4, random));
      for (const level of ['easy', 'medium', 'hard'] as const) sum[level] += brought(level, deal, random);
    }
    // Measured over thousands of deals, each step is worth about 30 points here; half of that is asked for.
    expect(sum.medium - sum.easy).toBeGreaterThan(160 * 12);
    expect(sum.hard - sum.medium).toBeGreaterThan(160 * 8);
  }, 20_000);

  it('knows nothing it could not know: other hands behind the same table change nothing', () => {
    const random = seeded(23);
    for (const contract of ['complex', 'kingOfHearts', 'trix'] as Contract[]) {
      let deal = doubleForComputers(createDeal(contract, 0, random));
      for (let move = 0; move < 5; move++) deal = playCard(deal, turnOf(deal), legalPlays(deal, turnOf(deal))[0] ?? handsOf(deal)[turnOf(deal)][0]);
      const seat = turnOf(deal);
      const [one, other] = [0, 1, 2, 3].filter((who) => who !== seat && handsOf(deal)[who].length > 8);
      const swapped = handsOf(deal).map((hand) => [...hand]);
      const open = new Set(deal.contract === 'trix' ? [] : deal.doubled.map(({ card }) => card));
      const [mine, theirs] = [one, other].map((who) => swapped[who].filter(({ id }) => !open.has(id)));
      const count = Math.min(mine.length, theirs.length, 6);
      const give = (who: number, away: Card[], got: Card[]): Card[] => [...swapped[who].filter((card) => !away.includes(card)), ...got];
      const hands = swapped.map((hand, who) => (who === one ? give(one, mine.slice(0, count), theirs.slice(0, count)) : who === other ? give(other, theirs.slice(0, count), mine.slice(0, count)) : hand));
      const behind: TrixDeal = deal.contract === 'trix' ? { ...deal, hands } : { ...deal, round: { ...deal.round, hands } };
      expect(playAt('hard', behind, seat, ALONE, seeded(5)), contract).toEqual(playAt('hard', deal, seat, ALONE, seeded(5)));
    }
  });

  it('never gives a partner who has the trick a card that costs, however easy', () => {
    const random = seeded(31);
    for (let i = 0; i < 60; i++) {
      let deal = doubleForComputers(createDeal('complex', i % 4, random));
      while (deal.phase === 'playing' && deal.contract !== 'trix') {
        const seat = turnOf(deal);
        const { trick } = deal.round;
        const card = playAt('easy', deal, seat, PAIRS, random)!;
        const partnerHasIt = trick.length > 0 && trickWinner(trick, null).seat === (seat + 2) % 4;
        if (partnerHasIt && isPenalty(card, 'complex')) expect(legalPlays(deal, seat).every((one) => isPenalty(one, 'complex')) || card === choosePlay(deal, seat, PAIRS)).toBe(true);
        deal = playCard(deal, seat, card);
      }
    }
  });

  it('lets each seat double at its own level, and leaves the reader to say it themselves', () => {
    const random = seeded(41);
    const deal = createDeal('complex', 0, random);
    if (deal.phase !== 'doubling') throw new Error('somebody always holds a queen');
    const said = doubleAt(() => 'hard', deal, ALONE, deal.asked[0], random);
    expect(said).toMatchObject({ phase: 'doubling', asked: [deal.asked[0]] });
    expect(doubleAt(() => 'medium', deal, ALONE)).toEqual(doubleForComputers(deal));
    expect(doubleAt(() => 'hard', deal, ALONE, undefined, random).phase).toBe('playing');
  });

  it('hears nothing of what the reader doubled when it says what it doubles itself', () => {
    const random = seeded(43);
    for (let i = 0; i < 24; i++) {
      const deal = createDeal('complex', i % 4, random);
      const mine = doublable(deal, 0).map(({ id }) => id);
      if (mine.length === 0) continue;
      const others = (cards: string[]) => {
        const said = doubleAt(() => 'hard', doubleCards(deal, 0, cards), i % 2 ? PAIRS : ALONE, undefined, seeded(i + 1));
        return said.contract === 'trix' ? [] : said.doubled.filter(({ seat }) => seat !== 0);
      };
      expect(others(mine), `deal ${i}`).toEqual(others([]));
    }
  });

  it('names a contract that is left, at every level', () => {
    const random = seeded(47);
    for (const level of ['easy', 'medium', 'hard'] as const) {
      const game = beginDeal(createGame({ teams: true, complex: true }, random), random);
      const only = { ...game, remaining: ['trix'] as Contract[] };
      expect(contractAt(level, only, random)).toBe('trix');
      expect(() => chooseContract(game, contractAt(level, game, random))).not.toThrow();
    }
  });
});
