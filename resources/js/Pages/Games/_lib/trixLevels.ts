// How تركس is played at each level. The middle one is `trixAi.ts` itself, the
// players of the online tables. The easy one is the same player on a tired night;
// the hard one thinks ahead (`cardGames/foresight.ts`).

import { createDeck, type Card } from '@/Domain/games/cards';
import { bestChoice, distinctCards, guessHands, usualFirst, voidsShown, type Unseen } from './cardGames/foresight';
import { power } from './cardGames/hand';
import { trickWinner, type Seat } from './cardGames/trick';
import type { Level } from './levels';
import { canDouble, cardCost, chooseContract, doublable, doubleCards, isPenalty, kingOf, legalPlays, pass, playCard, scoreDeal, type Contract, type TrixDeal, type TrixGame, type TrixOptions } from './trix';
import { chooseContractFor, chooseDoubles, choosePlay, doubleForComputers } from './trixAi';

type AvoidDeal = Exclude<TrixDeal, { contract: 'trix' }>;

/**
 * Deals the hard player plays out in its head: for a card, for the contract, and for
 * its doubles. All three may have to say what they double at the same moment, and an
 * old phone must not stop for it.
 */
const PLAYOUTS = 40;
const PLAYOUTS_NAMING = 120;
const PLAYOUTS_DOUBLES = 60;

const partnerOf = (seat: Seat): Seat => (seat + 2) % 4;
const turnOf = (deal: TrixDeal): Seat => (deal.contract === 'trix' ? deal.turn : deal.round.turn);
const handsOf = (deal: TrixDeal): Card[][] => (deal.contract === 'trix' ? deal.hands : deal.round.hands);

/** The deal from here on, with the middle player in every seat. */
function playOut(deal: TrixDeal, options: TrixOptions): TrixDeal {
  let now = deal;
  while (now.phase === 'playing') {
    const seat = turnOf(now);
    const card = choosePlay(now, seat, options);
    now = card ? playCard(now, seat, card) : pass(now, seat);
  }
  return now;
}

/** What a finished deal brings a seat, with its partner's share. */
function worthTo(seat: Seat, deal: TrixDeal, { teams }: TrixOptions): number {
  const points = scoreDeal(deal);
  return teams ? points[seat] + points[partnerOf(seat)] : points[seat];
}

/** What a seat can know: its own cards, those on the table, the suits others ran out of, the doubled cards that lie open. */
function unseenBy(deal: TrixDeal, seat: Seat): Unseen {
  const hands = handsOf(deal);
  const tricks = deal.contract === 'trix' ? [] : [...deal.round.history.map(({ plays }) => plays), deal.round.trick];
  const laid = deal.contract === 'trix' ? Object.entries(deal.layout.laid).flatMap(([suit, powers]) => powers.map((one) => `${suit}${one === 14 ? 1 : one}`)) : [];
  const gone = new Set([...hands[seat].map(({ id }) => id), ...laid, ...tricks.flat().map(({ card }) => card.id)]);
  return {
    cards: createDeck().filter(({ id }) => !gone.has(id)),
    counts: hands.map((hand, other) => (other === seat ? 0 : hand.length)),
    voids: voidsShown(tricks, hands.length),
    // While a deal is being doubled nobody's word is out yet.
    open: deal.contract === 'trix' || deal.phase === 'doubling' ? undefined : new Map(deal.doubled.filter((one) => one.seat !== seat).map((one) => [one.card, one.seat])),
  };
}

/** The same deal with a guess in the other hands. */
function guessed(deal: TrixDeal, seat: Seat, unseen: Unseen, random: () => number): TrixDeal {
  const hands = guessHands(unseen, random);
  hands[seat] = handsOf(deal)[seat];
  if (deal.contract === 'trix') return { ...deal, hands };
  // Whoever would have a king or a queen in this guess is the one who is asked.
  const asked = deal.phase === 'doubling' ? [0, 1, 2, 3].filter((other) => hands[other].some((card) => canDouble(card, deal.contract))) : deal.asked;
  // Everyone says at the same moment, so what a seat has already said is not in the guess.
  const doubled = deal.phase === 'doubling' ? [] : deal.doubled;
  return { ...deal, asked, doubled, round: { ...deal.round, hands } };
}

function thinkPlay(deal: TrixDeal, seat: Seat, options: TrixOptions, random: () => number, playouts: number): Card | null {
  const legal = legalPlays(deal, seat);
  if (legal.length < 2) return legal[0] ?? null;
  const unseen = unseenBy(deal, seat);
  const choices = deal.contract === 'trix' ? legal : distinctCards(legal, unseen.cards, (card) => cardCost(card, deal.contract));
  return bestChoice(usualFirst(choosePlay(deal, seat, options)!, choices), playouts, () => guessed(deal, seat, unseen, random), (card, world) => worthTo(seat, playOut(playCard(world, seat, card), options), options));
}

/** How often the easy player misses the right card. */
const SLIPS = 0.4;

/** Any card but the best: never one that costs the partner who has the trick, and never the one that costs most. */
function slipPlay(deal: TrixDeal, seat: Seat, options: TrixOptions, random: () => number): Card | null {
  const right = choosePlay(deal, seat, options);
  if (!right || random() >= SLIPS) return right;
  const legal = legalPlays(deal, seat);
  const { contract } = deal;
  const partnerHasIt = options.teams && contract !== 'trix' && deal.round.trick.length > 0 && trickWinner(deal.round.trick, null).seat === partnerOf(seat);
  const others = legal.filter((card) => card !== right && card.id !== 'H13' && !(partnerHasIt && isPenalty(card, contract)));
  return others.length > 0 ? others[Math.floor(random() * others.length)] : right;
}

/** The card a seat plays at this level, or null to pass. */
export function playAt(level: Level, deal: TrixDeal, seat: Seat, options: TrixOptions, random: () => number = Math.random, playouts = PLAYOUTS): Card | null {
  if (level === 'hard') return thinkPlay(deal, seat, options, random, playouts);
  return level === 'easy' ? slipPlay(deal, seat, options, random) : choosePlay(deal, seat, options);
}

/** What the king of an ordinary hand gets out of each contract, alone and with a partner: measured over 30,000 deals each. */
const ORDINARY: Record<Contract, readonly [number, number]> = {
  queens: [-26, -51],
  diamonds: [-34, -66],
  tricks: [-50, -98],
  kingOfHearts: [-19, -38],
  trix: [124, 249],
  complex: [-131, -256],
};

function thinkContract(game: TrixGame, random: () => number, playouts: number): Contract {
  const seat = kingOf(game);
  const hand = game.hands![seat];
  const held = new Set(hand.map(({ id }) => id));
  const unseen: Unseen = { cards: createDeck().filter(({ id }) => !held.has(id)), counts: game.hands!.map((cards, other) => (other === seat ? 0 : cards.length)), voids: voidsShown([], 4) };
  return bestChoice(
    usualFirst(chooseContractFor(game.hands!, seat, game.remaining), game.remaining),
    playouts,
    () => guessHands(unseen, random).map((cards, other) => (other === seat ? hand : cards)),
    (contract, hands) => {
      const { deal } = chooseContract({ ...game, hands }, contract);
      return worthTo(seat, playOut(doubleForComputers(deal!), game.options), game.options) - ORDINARY[contract][game.options.teams ? 1 : 0];
    },
  );
}

/** Each card the seat may double, by itself: is the deal better with it, whatever the others say? */
function thinkDoubles(deal: AvoidDeal, seat: Seat, options: TrixOptions, random: () => number, playouts: number): string[] {
  const unseen = unseenBy(deal, seat);
  const cards = doublable(deal, seat).map(({ id }) => id);
  const usual = chooseDoubles(deal, seat);
  return cards.filter((card) =>
    bestChoice(usual.includes(card) ? [[card], []] : [[], [card]], playouts / cards.length, () => guessed(deal, seat, unseen, random), (said, world) =>
      worthTo(seat, playOut(doubleForComputers(doubleCards(world, seat, said)), options), options),
    ).length > 0,
  );
}

/** The contract the king names at this level. */
export function contractAt(level: Level, game: TrixGame, random: () => number = Math.random, playouts = PLAYOUTS_NAMING): Contract {
  if (level === 'hard') return thinkContract(game, random, playouts);
  if (level === 'easy' && random() < SLIPS) return game.remaining[Math.floor(random() * game.remaining.length)];
  return chooseContractFor(game.hands!, kingOf(game), game.remaining);
}

/** The computer seats say what they double, each at its own level. `reader`, when given, is left to say it themselves. */
export function doubleAt(levelOf: (seat: Seat) => Level, deal: TrixDeal, options: TrixOptions, reader?: Seat, random: () => number = Math.random, playouts = PLAYOUTS_DOUBLES): TrixDeal {
  if (deal.phase !== 'doubling') return deal;
  const said = deal.asked.filter((seat) => seat !== reader).map((seat) => ({ seat, cards: levelOf(seat) === 'hard' ? thinkDoubles(deal, seat, options, random, playouts) : chooseDoubles(deal, seat) }));
  return said.reduce<TrixDeal>((next, { seat, cards }) => doubleCards(next, seat, cards), deal);
}
