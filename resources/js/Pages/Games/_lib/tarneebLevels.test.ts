import { describe, expect, it } from 'vitest';
import type { Card } from '@/Domain/games/cards';
import type { Level } from './levels';
import { DEFAULT_TARNEEB, bid, createRound, isRedeal, legalPlays, playCard, scoreRound, teamOf, type TarneebRound } from './tarneeb';
import { createRound41, score41 } from './tarneeb41';
import { actAt } from './tarneebLevels';
import { trickWinner } from './cardGames/trick';

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

/** The first pair at this level against the other at the middle one: what the first is ahead by. */
function ahead(level: Level, start: TarneebRound, random: () => number): number {
  let round = start;
  // Half as many playouts as at the table, to be quick.
  while (round.turn !== null) round = actAt(teamOf(round.turn) === 0 ? level : 'medium', round, round.turn, random, 40);
  if (round.flipped) return score41(round).reduce((sum, points, seat) => sum + (teamOf(seat) === 0 ? points : -points), 0);
  if (isRedeal(round)) return 0;
  const [ours, theirs] = scoreRound(round);
  return ours - theirs;
}

/** What a pair gains a round by playing at one level instead of another, on the same cards. */
function gain(better: Level, worse: Level, rounds: number, deal: (dealer: number, random: () => number) => TarneebRound): number {
  const random = seeded(1);
  let sum = 0;
  for (let i = 0; i < rounds; i++) {
    const start = deal(i % 4, random);
    sum += ahead(better, start, random) - ahead(worse, start, random);
  }
  return sum / rounds;
}

describe.each([
  { way: '41', deal: (dealer: number, random: () => number) => createRound41(dealer, random) },
  { way: 'the auction', deal: (dealer: number, random: () => number) => createRound(DEFAULT_TARNEEB, dealer, random) },
])('the three levels of $way', ({ deal }) => {
  // Measured over thousands of rounds: the easy pair loses 1.3 to 3.5 a round, and the hard one wins 2 to 3.
  it('plays better in the middle than at the easy one', () => expect(gain('medium', 'easy', 300, deal)).toBeGreaterThan(0.5));
  it('plays better at the hard one than in the middle', () => expect(gain('hard', 'medium', 40, deal)).toBeGreaterThan(0.5), 20_000);

  it('knows nothing it could not know: other hands behind the same table change nothing', () => {
    const start = deal(0, seeded(6));
    const turn = start.turn!;
    const [one, other] = [0, 1, 2, 3].filter((seat) => seat !== turn);
    const open = start.flipped?.id;
    const [mine, theirs] = [one, other].map((seat) => start.hands[seat].filter(({ id }) => id !== open).slice(0, 7));
    const give = (seat: number, away: Card[], got: Card[]): Card[] => [...start.hands[seat].filter((card) => !away.includes(card)), ...got];
    const hands = start.hands.map((hand, seat) => (seat === one ? give(one, mine, theirs) : seat === other ? give(other, theirs, mine) : hand));
    const { auction, phase } = actAt('hard', { ...start, hands }, turn, seeded(5));
    expect({ auction, phase }).toEqual((({ auction: a, phase: p }) => ({ auction: a, phase: p }))(actAt('hard', start, turn, seeded(5))));
  });
});

it('never cuts or covers a partner who has the trick by a slip', () => {
  const random = seeded(13);
  for (let i = 0; i < 40; i++) {
    let round = createRound41(i % 4, random);
    while (round.turn !== null) {
      const seat = round.turn;
      const partnerHasIt = round.phase === 'playing' && round.trick.length > 0 && teamOf(trickWinner(round.trick, round.trump).seat) === teamOf(seat);
      const next = actAt('easy', round, seat, random);
      if (partnerHasIt) expect(next).toEqual(actAt('medium', round, seat));
      round = next;
    }
  }
});

it('leads the trump by a slip only when nothing else is held', () => {
  const start = bid(createRound(DEFAULT_TARNEEB, 3, seeded(2)), 0, 7);
  const random = seeded(3);
  const round: TarneebRound = { ...start, phase: 'playing', trump: 'S', declarer: 0, turn: 0, auction: { ...start.auction, complete: true } };
  for (let i = 0; i < 40; i++) {
    const [{ card }] = actAt('easy', round, 0, random).trick;
    if (card.suit === 'S') expect(playCard(round, 0, card)).toEqual(actAt('medium', round, 0));
  }
  expect(legalPlays(round, 0)).toHaveLength(13);
});
