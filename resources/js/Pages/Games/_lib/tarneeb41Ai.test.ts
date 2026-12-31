import { describe, expect, it } from 'vitest';
import type { Card, Suit } from '@/Domain/games/cards';
import { playCard, type TarneebRound } from './tarneeb';
import { applyRound41, bid41, bidOf, createMatch41, createRound41, score41, tricksOf } from './tarneeb41';
import { chooseBid41, choosePlay41, expectedTricks } from './tarneeb41Ai';

const POWER: Record<string, number> = { A: 1, K: 13, Q: 12, J: 11, T: 10 };
/** 'H:AK2 S:9' as cards. */
const cards = (text: string): Card[] =>
  text.split(' ').flatMap((group) => {
    const [suit, ranks] = group.split(':') as [Suit, string];
    return [...ranks].map((sign) => {
      const rank = POWER[sign] ?? Number(sign);
      return { id: `${suit}${rank}`, rank, suit, faceUp: true };
    });
  });

function random(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 48271) % 2147483647;
    return state / 2147483647;
  };
}

/** One round, bid and played by the computer in every seat. */
function play(round: TarneebRound): TarneebRound {
  let current = round;
  while (current.phase === 'bidding') current = bid41(current, current.turn ?? 0, chooseBid41(current, current.turn ?? 0));
  while (current.turn !== null) current = playCard(current, current.turn, choosePlay41(current, current.turn));
  return current;
}

/** A trick under way, with these bids and this hand for seat 0. */
function table(bids: number[], hand: Card[], trick: { seat: number; card: Card }[]): TarneebRound {
  const start: TarneebRound = { ...createRound41(3, random(1)), trump: 'H' };
  const round = bids.reduce((current, value, seat) => bid41(current, seat, value), start);
  return { ...round, hands: [hand, ...round.hands.slice(1)], trick, turn: 0 };
}

describe('the bid', () => {
  const hands = {
    poor: cards('H:42 S:9753 D:T864 C:863'),
    strong: cards('H:AKQ9753 S:A4 D:K7 C:92'),
  };

  it('is 3 on a hand with nothing in it', () => {
    const round = { ...createRound41(3), trump: 'H' as const, hands: [hands.poor, [], [], []] };
    expect(expectedTricks(hands.poor, 'H')).toBeLessThan(2);
    expect(chooseBid41(round, 0)).toBe(3);
  });

  it('goes up with the trumps and the aces', () => {
    const round = { ...createRound41(3), trump: 'H' as const, hands: [hands.strong, [], [], []] };
    expect(chooseBid41(round, 0)).toBeGreaterThanOrEqual(6);
  });

  it('counts the suit that is the trump this round, whichever it is', () => {
    const [asHearts, asClubs] = (['H', 'C'] as const).map((trump) => expectedTricks(hands.strong, trump));
    expect(asHearts).toBeGreaterThan(asClubs + 2);
  });

  it('is made more often than not', () => {
    const next = random(11);
    let made = 0;
    for (let deal = 0; deal < 200; deal++) {
      const round = play(createRound41(deal % 4, next));
      made += [0, 1, 2, 3].filter((seat) => tricksOf(round, seat) >= (bidOf(round, seat) ?? 0)).length;
    }
    expect(made / 800).toBeGreaterThan(0.55);
  });
});

describe('the play', () => {
  it('leaves a trick to the partner who needs it', () => {
    const hand = cards('S:A3 H:2');
    const round = table([3, 3, 3, 3], hand, [
      { seat: 1, card: cards('S:4')[0] },
      { seat: 2, card: cards('S:K')[0] },
      { seat: 3, card: cards('S:5')[0] },
    ]);
    expect(choosePlay41(round, 0).id).toBe('S3');
  });

  it('takes one from the other side as cheaply as it can when it plays last', () => {
    const hand = cards('S:AJ3 H:2');
    const round = table([3, 3, 3, 3], hand, [
      { seat: 1, card: cards('S:T')[0] },
      { seat: 2, card: cards('S:4')[0] },
      { seat: 3, card: cards('S:5')[0] },
    ]);
    expect(choosePlay41(round, 0).id).toBe('S11');
  });

  it('cuts with the trump of the round, not with a heart', () => {
    const trick = [
      { seat: 1, card: cards('S:K')[0] },
      { seat: 2, card: cards('S:4')[0] },
      { seat: 3, card: cards('S:5')[0] },
    ];
    const round = { ...table([5, 3, 3, 3], cards('H:A2 C:3'), trick), trump: 'C' as const };
    expect(choosePlay41(round, 0).id).toBe('C3');
  });

  it('leads an ace while its bid is open', () => {
    expect(choosePlay41(table([5, 3, 3, 3], cards('D:A4 C:82 H:3'), []), 0).id).toBe('D1');
  });
});

it('plays whole matches to an end', () => {
  const next = random(5);
  for (let i = 0; i < 10; i++) {
    let match = createMatch41();
    while (match.winner === null && match.round < 60) match = applyRound41(match, score41(play(createRound41(match.dealer, next))));
    expect(match.winner).not.toBeNull();
  }
});
