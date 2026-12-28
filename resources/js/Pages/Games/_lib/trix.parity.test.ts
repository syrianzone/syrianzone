import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Card, Suit } from '@/Domain/games/cards';
import {
  CONTRACTS,
  beginDeal,
  chooseContract,
  createGame,
  doublable,
  doubleCards,
  finishDeal,
  kingOf,
  legalPlays,
  pass,
  playCard,
  scoreDeal,
  standings,
  type Contract,
  type TrixDeal,
  type TrixGame,
} from './trix';
import { chooseContractFor, chooseDoubles, choosePlay, fit } from './trixAi';

/**
 * Online Trix is refereed by the server (app/Support/Cards/Trix.php) and its
 * bots are app/Support/Cards/TrixAi.php; the offline table runs this folder's
 * TypeScript. Both read tests/fixtures/trix-parity.json and must agree on every
 * step of two whole sessions (one each way of scoring): the contract the
 * computer names, the cards it doubles, the legal cards, its card or pass, the
 * refusals, each deal's points and the final standings. tests/Feature/Cards/TrixParityTest.php is
 * the PHP side.
 *
 * Regenerate the fixture (only when the rules change on purpose) with
 *   UPDATE_CARD_PARITY=1 npx vitest run resources/js/Pages/Games/_lib/trix.parity.test.ts
 */
const FIXTURE = resolve(__dirname, '../../../../../tests/fixtures/trix-parity.json');

/** A card id, or null for a pass in the trix contract. */
type Move = string | null;

interface Step {
  seat: number;
  legal: string[];
  ai: Move;
  action: Move;
  rejected: { seat: number; action: Move }[];
}

/** One seat saying what it doubles, before the first card. */
interface DoublingStep {
  seat: number;
  doublable: string[];
  ai: string[];
  cards: string[];
  rejected: { seat: number; cards: string[] }[];
}

interface DealCase {
  king: number;
  remaining: Contract[];
  hands: string[][];
  ai_contract: Contract;
  contract: Contract;
  doubling: DoublingStep[];
  steps: Step[];
  points: number[];
}

interface SessionCase {
  teams: boolean;
  first_king: number;
  deals: DealCase[];
  scores: number[];
  standings: { totals: number[]; winner: number | null };
}

interface Fixture {
  sessions: SessionCase[];
  fits: { hand: string[]; fit: Record<Contract, number> }[];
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
const turnOf = (deal: TrixDeal) => (deal.contract === 'trix' ? deal.turn : deal.round.turn);
const handsOf = (deal: TrixDeal) => (deal.contract === 'trix' ? deal.hands : deal.round.hands);

function apply(deal: TrixDeal, seat: number, move: Move): TrixDeal {
  return move === null ? pass(deal, seat) : playCard(deal, seat, card(move));
}

function refused(deal: TrixDeal, seat: number, move: Move): boolean {
  try {
    apply(deal, seat, move);
    return false;
  } catch {
    return true;
  }
}

function attempts(deal: TrixDeal, seat: number, random: () => number): Step['rejected'] {
  const other = (seat + 1 + Math.floor(random() * 3)) % 4;
  const hand = handsOf(deal)[seat];
  const legal = new Set(ids(legalPlays(deal, seat)));
  const out: Step['rejected'] = [{ seat: other, action: handsOf(deal)[other][0]?.id ?? null }, { seat, action: null }];
  const illegal = hand.find((c) => !legal.has(c.id));
  if (illegal) out.push({ seat, action: illegal.id });
  out.push({ seat, action: handsOf(deal)[other][0]?.id ?? 'S1' });
  return out.filter((attempt) => refused(deal, attempt.seat, attempt.action));
}

function doublingRefused(deal: TrixDeal, seat: number, cards: string[]): boolean {
  try {
    doubleCards(deal, seat, cards);
    return false;
  } catch {
    return true;
  }
}

/** Every seat asked says what it doubles: the computer's choice, or one a person might make. */
function playDoubling(deal: TrixDeal, random: () => number): { deal: TrixDeal; steps: DoublingStep[] } {
  const steps: DoublingStep[] = [];
  let next = deal;
  while (next.phase === 'doubling') {
    const seat = next.asked[0];
    const allowed = ids(doublable(next, seat));
    const ai = chooseDoubles(next, seat);
    const cards = random() < 0.4 ? allowed.filter(() => random() < 0.5) : ai;
    const spare = handsOf(next)[seat].find((held) => !allowed.includes(held.id));
    const unasked = [0, 1, 2, 3].find((other) => next.phase === 'doubling' && !next.asked.includes(other));
    const rejected = [{ seat, cards: [allowed[0], allowed[0]] }, { seat, cards: [spare!.id] }];
    if (unasked !== undefined) rejected.push({ seat: unasked, cards: [] });
    steps.push({ seat, doublable: allowed, ai, cards, rejected: rejected.filter((attempt) => doublingRefused(next, attempt.seat, attempt.cards)) });
    next = doubleCards(next, seat, cards);
  }
  return { deal: next, steps };
}

function playSession(teams: boolean, random: () => number): SessionCase {
  let game: TrixGame = beginDeal(createGame({ teams }, random), random);
  const firstKing = game.firstKing;
  const deals: DealCase[] = [];
  while (!game.complete) {
    const king = kingOf(game);
    const hands = game.hands!.map(ids);
    const remaining = [...game.remaining];
    const aiContract = chooseContractFor(game.hands!, king, game.remaining);
    const contract = random() < 0.3 ? remaining[Math.floor(random() * remaining.length)] : aiContract;
    game = chooseContract(game, contract);

    const steps: Step[] = [];
    const { deal: opened, steps: doubling } = playDoubling(game.deal!, random);
    let deal = opened;
    while (deal.phase === 'playing') {
      const seat = turnOf(deal);
      const legal = ids(legalPlays(deal, seat));
      const ai = choosePlay(deal, seat, game.options)?.id ?? null;
      const action = legal.length > 0 && random() < 0.25 ? legal[Math.floor(random() * legal.length)] : ai;
      const rejected = random() < 0.15 ? attempts(deal, seat, random) : [];
      steps.push({ seat, legal, ai, action, rejected });
      deal = apply(deal, seat, action);
    }
    game = { ...game, deal };
    deals.push({ king, remaining, hands, ai_contract: aiContract, contract, doubling, steps, points: scoreDeal(deal) });
    game = finishDeal(game);
    if (!game.complete) game = beginDeal(game, random);
  }
  return { teams, first_king: firstKing, deals, scores: game.scores, standings: standings(game) };
}

function buildFixture(): Fixture {
  const random = lcg(20261214);
  const sessions = [playSession(false, random), playSession(true, random)];
  // `+ 0` turns -0, which JSON cannot hold, into 0.
  const fits: Fixture['fits'] = [];
  for (let n = 0; n < 12; n++) {
    const hand = beginDeal(createGame({ teams: false }, random), random).hands![n % 4];
    fits.push({ hand: ids(hand), fit: Object.fromEntries(CONTRACTS.map((c) => [c, fit(hand, c) + 0])) as Record<Contract, number> });
  }
  return { sessions, fits };
}

function readFixture(): Fixture {
  return JSON.parse(readFileSync(FIXTURE, 'utf8')) as Fixture;
}

describe('trix rules parity fixture', () => {
  it('replays both sessions to the same options, computer choices, points and standings', () => {
    if (process.env.UPDATE_CARD_PARITY) writeFileSync(FIXTURE, `${JSON.stringify(buildFixture())}\n`);
    expect(readFixture()).toEqual(buildFixture());
  });

  it('covers every contract, passes, refusals and human choices', () => {
    const { sessions } = readFixture();
    expect(sessions.map((s) => s.deals.length)).toEqual([20, 20]);
    const deals = sessions.flatMap((s) => s.deals);
    for (const contract of CONTRACTS) expect(deals.filter((d) => d.contract === contract)).toHaveLength(8);
    expect(deals.some((d) => d.contract !== d.ai_contract)).toBe(true);
    const steps = deals.flatMap((d) => d.steps);
    expect(steps.some((s) => s.action === null)).toBe(true);
    expect(steps.some((s) => s.rejected.length > 0)).toBe(true);
    expect(steps.some((s) => s.ai !== s.action)).toBe(true);
    const doubling = deals.flatMap((d) => d.doubling);
    expect(doubling.some((s) => s.cards.length > 0)).toBe(true);
    expect(doubling.some((s) => s.cards.length === 0)).toBe(true);
    expect(doubling.some((s) => s.ai.join() !== s.cards.join())).toBe(true);
    expect(doubling.every((s) => s.rejected.length > 1)).toBe(true);
  });
});
