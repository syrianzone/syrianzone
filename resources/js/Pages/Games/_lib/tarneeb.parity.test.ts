import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Card, Suit } from '@/Domain/games/cards';
import { applyRound, createMatch } from './cardGames/match';
import {
  DEFAULT_TARNEEB,
  TARNEEB_PLAYERS,
  TARNEEB_TEAMS,
  bid,
  chooseTrump,
  createRound,
  isRedeal,
  legalBids,
  legalPlays,
  pass,
  playCard,
  scoreRound,
  tarneebScore,
  teamOf,
  type TarneebRound,
} from './tarneeb';
import { chooseBid, choosePlay, chooseTrump as aiTrump } from './tarneebAi';

/**
 * Online tarneeb is refereed by the server (app/Support/Cards/Tarneeb.php) and
 * its bots are app/Support/Cards/TarneebAi.php; the offline table runs this
 * folder's TypeScript. Both read tests/fixtures/tarneeb-parity.json and must
 * agree on every step: the legal bids and cards, the computer's choice, the
 * refusals and the score. tests/Feature/Cards/TarneebParityTest.php is the PHP
 * side.
 *
 * Regenerate the fixture (only when the rules change on purpose) with
 *   UPDATE_CARD_PARITY=1 npx vitest run resources/js/Pages/Games/_lib/tarneeb.parity.test.ts
 */
const FIXTURE = resolve(__dirname, '../../../../../tests/fixtures/tarneeb-parity.json');

type Action = { type: 'bid'; value: number } | { type: 'pass' } | { type: 'trump'; suit: Suit } | { type: 'play'; card: string };

interface Step {
  seat: number;
  phase: 'bidding' | 'trump' | 'playing';
  legal_bids: number[];
  legal_cards: string[];
  /** What the computer would do here. */
  ai: Action;
  /** What was done: the computer's choice, or now and then another legal one. */
  action: Action;
  /** Actions tried first that the rules refused. */
  rejected: { seat: number; action: Action }[];
}

interface RoundCase {
  dealer: number;
  hands: string[][];
  steps: Step[];
  final: {
    declarer: number | null;
    high_bid: number | null;
    trump: Suit | null;
    tricks: [number, number];
    redeal: boolean;
    points: [number, number];
  };
}

interface Fixture {
  rounds: RoundCase[];
  scores: { bid: number; declarer_team: 0 | 1; tricks: [number, number]; points: [number, number] }[];
  matches: { points: [number, number][]; scores: number[]; winner: number | null; dealer: number; round: number }[];
}

/** A small deterministic generator, so the fixture is the same on every run. */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

const card = (id: string): Card => ({ id, suit: id[0] as Suit, rank: Number(id.slice(1)), faceUp: true });
const ids = (cards: Card[]) => cards.map((c) => c.id);

function apply(round: TarneebRound, seat: number, action: Action): TarneebRound {
  switch (action.type) {
    case 'bid':
      return bid(round, seat, action.value);
    case 'pass':
      return pass(round, seat);
    case 'trump':
      return chooseTrump(round, seat, action.suit);
    case 'play':
      return playCard(round, seat, card(action.card));
  }
}

function refused(round: TarneebRound, seat: number, action: Action): boolean {
  try {
    apply(round, seat, action);
    return false;
  } catch {
    return true;
  }
}

function aiAction(round: TarneebRound, seat: number): Action {
  if (round.phase === 'bidding') {
    const value = chooseBid(round, seat);
    return value === null ? { type: 'pass' } : { type: 'bid', value };
  }
  if (round.phase === 'trump') return { type: 'trump', suit: aiTrump(round, seat) };
  return { type: 'play', card: choosePlay(round, seat).id };
}

function legalActions(round: TarneebRound): Action[] {
  if (round.phase === 'bidding') return [...legalBids(round).map((value) => ({ type: 'bid', value }) as Action), { type: 'pass' }];
  if (round.phase === 'trump') return (['S', 'H', 'D', 'C'] as Suit[]).map((suit) => ({ type: 'trump', suit }));
  return ids(legalPlays(round, round.turn ?? 0)).map((id) => ({ type: 'play', card: id }));
}

/** A few things a client might send that the rules must refuse. */
function attempts(round: TarneebRound, seat: number, random: () => number): { seat: number; action: Action }[] {
  const other = (seat + 1 + Math.floor(random() * 3)) % TARNEEB_PLAYERS;
  const hand = round.hands[seat];
  const out: { seat: number; action: Action }[] = [{ seat: other, action: legalActions(round)[0] }];
  if (round.phase === 'bidding') {
    out.push({ seat, action: { type: 'bid', value: (round.auction.highBid ?? 7) - (round.auction.highBid ? 0 : 1) } });
    out.push({ seat, action: { type: 'play', card: hand[0].id } });
  } else if (round.phase === 'trump') {
    out.push({ seat, action: { type: 'bid', value: 13 } });
  } else {
    const legal = new Set(ids(legalPlays(round, seat)));
    const illegal = hand.find((c) => !legal.has(c.id));
    if (illegal) out.push({ seat, action: { type: 'play', card: illegal.id } });
    out.push({ seat, action: { type: 'play', card: round.hands[other][0]?.id ?? 'S1' } });
    out.push({ seat, action: { type: 'pass' } });
  }
  return out.filter((attempt) => refused(round, attempt.seat, attempt.action));
}

function playRound(dealer: number, random: () => number): RoundCase {
  let round = createRound(DEFAULT_TARNEEB, dealer, random);
  const hands = round.hands.map(ids);
  const steps: Step[] = [];
  while (round.phase !== 'complete') {
    const seat = round.turn!;
    const phase = round.phase;
    const ai = aiAction(round, seat);
    const options = legalActions(round);
    const action = random() < 0.25 ? options[Math.floor(random() * options.length)] : ai;
    const rejected = random() < 0.2 ? attempts(round, seat, random) : [];
    steps.push({
      seat,
      phase,
      legal_bids: legalBids(round),
      legal_cards: ids(legalPlays(round, seat)),
      ai,
      action,
      rejected,
    });
    round = apply(round, seat, action);
  }
  return {
    dealer,
    hands,
    steps,
    final: {
      declarer: round.declarer,
      high_bid: round.auction.highBid,
      trump: round.trump,
      tricks: round.tricks,
      redeal: isRedeal(round),
      points: isRedeal(round) ? [0, 0] : scoreRound(round),
    },
  };
}

function buildFixture(): Fixture {
  const random = lcg(20261214);
  const rounds = Array.from({ length: 16 }, (_, n) => playRound(n % TARNEEB_PLAYERS, random));

  const scores: Fixture['scores'] = [];
  for (let value = DEFAULT_TARNEEB.minBid; value <= DEFAULT_TARNEEB.maxBid; value++) {
    for (let taken = 0; taken <= 13; taken++) {
      for (const team of [0, 1] as const) {
        const tricks: [number, number] = team === 0 ? [taken, 13 - taken] : [13 - taken, taken];
        scores.push({ bid: value, declarer_team: team, tricks, points: tarneebScore(value, team, tricks) });
      }
    }
  }

  const matches: Fixture['matches'] = [];
  const sequences: [number, number][][] = [
    [[40, 0], [1, 0]],
    [[40, 40], [1, 1]],
    [[40, 40], [2, 1]],
    [[-16, 26], [30, 0], [26, 0]],
    [[13, 0], [0, 8], [11, 0], [0, 13], [10, 3], [8, 0]],
  ];
  for (let n = 0; n < 6; n++) {
    sequences.push(Array.from({ length: 4 + n }, () => [Math.floor(random() * 30) - 8, Math.floor(random() * 30) - 8]));
  }
  for (const points of sequences) {
    let match = createMatch({ players: TARNEEB_PLAYERS, units: TARNEEB_TEAMS, target: DEFAULT_TARNEEB.target });
    for (const p of points) match = applyRound(match, p);
    matches.push({ points, scores: match.scores, winner: match.winner, dealer: match.dealer, round: match.round });
  }

  return { rounds, scores, matches };
}

function readFixture(): Fixture {
  return JSON.parse(readFileSync(FIXTURE, 'utf8')) as Fixture;
}

describe('tarneeb rules parity fixture', () => {
  it('replays every round to the same legal options, computer choices and score', () => {
    if (process.env.UPDATE_CARD_PARITY) writeFileSync(FIXTURE, `${JSON.stringify(buildFixture())}\n`);
    expect(readFixture()).toEqual(buildFixture());
  });

  it('covers redeals, made and failed contracts, kaboot, refusals and human choices', () => {
    const { rounds, scores } = readFixture();
    expect(rounds.some((r) => r.final.redeal)).toBe(true);
    const played = rounds.filter((r) => !r.final.redeal);
    const made = (r: RoundCase) => r.final.tricks[teamOf(r.final.declarer!)] >= r.final.high_bid!;
    expect(played.some(made)).toBe(true);
    expect(played.some((r) => !made(r))).toBe(true);
    expect(scores.some((s) => s.points.some((p) => p < 0))).toBe(true);
    const steps = rounds.flatMap((r) => r.steps);
    expect(steps.some((s) => s.rejected.length > 0)).toBe(true);
    expect(steps.some((s) => JSON.stringify(s.ai) !== JSON.stringify(s.action))).toBe(true);
  });
});
