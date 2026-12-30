import { describe, expect, it } from 'vitest';
import { cardOf } from './cardOnline';
import { describeTrix, doublesOf } from './describeTrix';
import { beginDeal, chooseContract, createGame, playCard, type TrixDeal, type TrixGame } from './trix';

type AvoidDeal = Exclude<TrixDeal, { contract: 'trix' }>;

/** Seat 0 to play the last card of a trick that seat 1 leads. */
function table(contract: 'complex' | 'queens', ...ids: string[]): TrixGame {
  const open = chooseContract(beginDeal(createGame({ teams: false, complex: contract === 'complex' })), contract);
  const { round, ...deal } = open.deal as AvoidDeal;
  const [mine, lead, second, third] = ids.map(cardOf);
  const hands = [[mine, cardOf('C3')], [cardOf('C4')], [cardOf('C5')], [cardOf('C6')]];
  const trick = [lead, second, third].map((card, i) => ({ seat: i + 1, card }));
  return { ...open, deal: { ...deal, asked: [], phase: 'playing', round: { ...round, leader: 1, turn: 0, trick, hands } } };
}
const after = (game: TrixGame): TrixGame => ({ ...game, deal: playCard(game.deal!, 0, (game.deal as AvoidDeal).round.hands[0][0]) });

describe('what a screen reader hears at the تركس table', () => {
  it('hears what a trick of الكومبلكس cost whoever took it', () => {
    const game = table('complex', 'S5', 'S9', 'S12', 'S2');
    expect(describeTrix(game, after(game))).toContain('الأكلة لمكدوس −40');
    const mine = table('complex', 'S1', 'S9', 'H13', 'S2');
    expect(describeTrix(mine, after(mine))).toContain('الأكلة لك −90');
  });

  it('hears only who took it where one thing counts', () => {
    const game = table('queens', 'S5', 'S9', 'S12', 'S2');
    expect(describeTrix(game, after(game))).toContain('الأكلة لمكدوس');
    expect(describeTrix(game, after(game))).not.toContain('−');
  });

  it('is told the kingdom before its first contract, in both kinds of match', () => {
    for (const complex of [false, true]) {
      const game = { ...beginDeal(createGame({ teams: true, complex })), firstKing: 1 };
      expect(describeTrix(null, game)).toBe('مملكة هادي');
    }
  });

  it('knows of no doubles before everyone has said', () => {
    const game = table('complex', 'S5', 'S9', 'S12', 'S2');
    const deal = game.deal as AvoidDeal;
    expect(doublesOf({ ...deal, phase: 'doubling', doubled: [{ seat: 2, card: 'S12' }] })).toEqual([]);
    expect(doublesOf({ ...deal, doubled: [{ seat: 2, card: 'S12' }] })).toMatchObject([{ seat: 2, held: false }]);
  });
});
