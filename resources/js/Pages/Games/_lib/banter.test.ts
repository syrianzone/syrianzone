import { describe, expect, it } from 'vitest';
import type { Card, Suit } from '@/Domain/games/cards';
import { matchTalk, penaltyTalk, roundTalk, talk41, tarneebTalk, trickTalk, trixTalk } from './banter';
import { DEFAULT_TARNEEB, bid, chooseTrump, createRound, pass, playCard, type TarneebRound } from './tarneeb';
import { bid41, bidOf, createRound41, tricksOf } from './tarneeb41';
import { choosePlay as chooseTarneebPlay } from './tarneebAi';
import { beginDeal, chooseContract, createGame, playCard as layCard, pass as passTrix, type TrixGame } from './trix';
import { choosePlay } from './trixAi';
import type { TrixDeal } from './trix';

const card = (suit: Suit, rank: number): Card => ({ id: `${suit}${rank}`, suit, rank, faceUp: true });
/** Seats 0 to 3 in turn, from `first`. */
const trick = (first: number, winner: number, ...cards: Card[]) => ({
  plays: cards.map((c, i) => ({ seat: (first + i) % 4, card: c })),
  winner,
});

describe('table talk', () => {
  it('lets the player who lost an ace to a trump complain first, and the partner of the reader praise', () => {
    // Hadi leads the ace of spades; the reader cuts it with a heart.
    const talks = trickTalk(trick(1, 0, card('S', 1), card('S', 5), card('S', 9), card('H', 2)), 'H');
    expect(talks.map(({ seat, moment }) => [seat, moment])).toEqual([
      [1, 'robbed'],
      [2, 'praise'],
    ]);
  });

  it('says nothing about a trick nobody cut, nor about a trump lead', () => {
    expect(trickTalk(trick(1, 1, card('S', 1), card('S', 5), card('S', 9), card('S', 2)), 'H')).toEqual([]);
    expect(trickTalk(trick(1, 1, card('H', 1), card('H', 5), card('H', 9), card('H', 2)), 'H')).toEqual([]);
  });

  it('never puts words in the mouth of the reader', () => {
    expect(trickTalk(trick(0, 1, card('S', 13), card('H', 5), card('S', 9), card('S', 2)), 'H').every((talk) => talk.seat !== 0)).toBe(true);
    expect(roundTalk(0, false, false)).toEqual([{ seat: 2, moment: 'fellPartner', chance: 0.9 }]);
    expect(penaltyTalk(trick(1, 0, card('H', 2), card('H', 13), card('H', 9), card('H', 1)), 'kingOfHearts')).toEqual([]);
  });

  it('always speaks up when the king of hearts lands on a computer player', () => {
    expect(penaltyTalk(trick(1, 3, card('H', 2), card('H', 13), card('H', 1), card('H', 4)), 'kingOfHearts')).toEqual([{ seat: 3, moment: 'sheikh', chance: 1 }]);
  });
});

/** The same shuffle every run. */
const seeded = (seed: number) => () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

describe('talk during a real round', () => {
  /** Every state of a round in which `declarer` bids `value`. */
  const round = (declarer: number, value: number): TarneebRound[] => {
    const states = [createRound(DEFAULT_TARNEEB, declarer, seeded(7))];
    const next = (state: TarneebRound) => states.push(state);
    while (states.at(-1)!.phase === 'bidding') {
      const now = states.at(-1)!;
      const seat = now.turn ?? 0;
      next(seat === declarer && now.auction.highBid === null ? bid(now, seat, value) : pass(now, seat));
    }
    next(chooseTrump(states.at(-1)!, declarer, 'H'));
    while (states.at(-1)!.phase === 'playing') {
      const now = states.at(-1)!;
      const seat = now.turn ?? 0;
      next(playCard(now, seat, chooseTarneebPlay(now, seat)));
    }
    return states;
  };
  const talks = (states: TarneebRound[]) => states.map((state, i) => tarneebTalk(states[i - 1] ?? null, state));

  it('opens with a word from the partner and ends with one about the bid', () => {
    const all = talks(round(1, 13));
    expect(all[0]).toEqual([{ seat: 2, moment: 'hello', chance: 1 }]);
    expect(all.at(-1)).toEqual([{ seat: 1, moment: 'fell', chance: 0.9 }]);
  });

  it('looks up at a bold bid only, and never speaks for the reader', () => {
    const moments = (value: number, declarer: number) => talks(round(declarer, value)).flat();
    expect(moments(13, 1).filter((talk) => talk.moment === 'boldBid')).toHaveLength(1);
    expect(moments(7, 1).filter((talk) => talk.moment === 'boldBid')).toHaveLength(0);
    expect(moments(13, 0).filter((talk) => talk.seat === 0)).toEqual([]);
  });

  it('in 41 has a computer player say so on reaching their bid, and closes with who fell', () => {
    const states = [createRound41(3, seeded(7))];
    for (const value of [6, 3, 3, 3]) states.push(bid41(states.at(-1)!, states.at(-1)!.turn ?? 0, value));
    while (states.at(-1)!.phase === 'playing') {
      const now = states.at(-1)!;
      const seat = now.turn ?? 0;
      states.push(playCard(now, seat, chooseTarneebPlay(now, seat)));
    }
    const end = states.at(-1)!;
    const said = states.map((state, i) => talk41(states[i - 1] ?? null, state));
    const seats = [0, 1, 2, 3];
    const home = (seat: number) => tricksOf(end, seat) >= (bidOf(end, seat) ?? 0);
    const reached = said.slice(0, -1).flat().filter((talk) => talk.moment === 'reached');
    const last = end.history.at(-1)!.winner;
    // Whoever gets there on the very last trick leaves the word to the round.
    const early = seats.filter((seat) => seat !== 0 && home(seat) && !(seat === last && tricksOf(end, seat) === bidOf(end, seat)));
    expect(reached.map((talk) => talk.seat).toSorted()).toEqual(early);
    expect(said.at(-1)!.filter((talk) => talk.moment === 'fell').map((talk) => talk.seat).toSorted()).toEqual(seats.filter((seat) => seat !== 0 && !home(seat)));
    expect(said.flat().every((talk) => talk.seat !== 0)).toBe(true);
    expect(said.flat().filter((talk) => talk.moment === 'boldBid')).toHaveLength(bidOf(end, 0) === 6 ? 0 : 1);
  });

  it('in التركس hears from whoever had nothing to lay, and once from the first to empty a hand', () => {
    const random = seeded(3);
    const start = beginDeal(createGame({ teams: false }, random), random);
    const games: TrixGame[] = [chooseContract(start, 'trix')];
    const passes: number[] = [];
    while (games.at(-1)!.deal?.phase === 'playing') {
      const now = games.at(-1)!;
      const deal = now.deal!;
      const seat = deal.contract === 'trix' ? deal.turn : deal.round.turn;
      const played = choosePlay(deal, seat, now.options);
      if (!played && seat !== 0) passes.push(seat);
      games.push({ ...now, deal: played ? layCard(deal, seat, played) : passTrix(deal, seat) });
    }
    const said = games.flatMap((game, i) => trixTalk(games[i - 1] ?? start, game));
    const deal = games.at(-1)!.deal;
    const first = deal?.contract === 'trix' ? deal.out[0] : null;
    const by = (moment: string) => said.filter((talk) => talk.moment === moment).map((talk) => talk.seat);
    expect(by('done')).toEqual(first === 0 ? [] : [first]);
    expect(passes.length).toBeGreaterThan(0);
    expect(by('stuck')).toEqual(passes);
    expect(said).toHaveLength(by('done').length + by('stuck').length);
  });

  it('in التدبيل hears from a computer player who doubled, once the cards are shown', () => {
    const random = seeded(5);
    const start = beginDeal(createGame({ teams: false }, random), random);
    const asked = chooseContract(start, 'queens');
    const deal = asked.deal as Exclude<TrixDeal, { contract: 'trix' }>;
    const played = (seats: number[]): TrixGame => ({ ...asked, deal: { ...deal, asked: [], phase: 'playing', doubled: seats.map((seat) => ({ seat, card: 'H12' })) } });
    expect(deal.phase).toBe('doubling');
    expect(trixTalk(start, asked)).toEqual([]);
    expect(trixTalk(asked, played([0, 3]))).toEqual([{ seat: 3, moment: 'doubled', chance: 0.8 }]);
    expect(trixTalk(asked, played([0]))).toEqual([]);
  });

  it('leaves the last word to the winner, or to the partner of a reader who won', () => {
    expect(matchTalk(3, false)).toEqual([{ seat: 3, moment: 'wonMatch', chance: 1 }]);
    expect(matchTalk(0, true)).toEqual([{ seat: 2, moment: 'wonTogether', chance: 1 }]);
    expect(matchTalk(0, false)).toEqual([{ seat: 1, moment: 'lostMatch', chance: 1 }]);
    expect(matchTalk(null, true)).toEqual([]);
  });
});
