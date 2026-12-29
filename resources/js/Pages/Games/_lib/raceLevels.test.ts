import { describe, expect, it } from 'vitest';
import * as barsis from './barsis';
import type { Level } from './levels';
import * as ludo from './ludo';
import { chooseRaceMove } from './raceLevels';
import type { RaceState } from './raceText';
import { seeded } from './solitaire';

const isLudo = (state: RaceState): state is ludo.LudoState => !('pool' in state);

/** The next state: a fair throw, or the move of whoever has the turn. */
function next(state: RaceState, level: Level, random: () => number): RaceState {
  if (state.phase === 'roll') return isLudo(state) ? ludo.roll(state, 1 + Math.floor(random() * 6)) : barsis.roll(state, barsis.drawThrows(random));
  const move = chooseRaceMove(state, level, random)!;
  return isLudo(state) ? ludo.move(state, move.piece) : barsis.move(state, move.piece, move.index);
}

/** How many of these matches between two the first level wins from the second. They take turns to begin, and the seed makes them the same every time. */
function wins(create: (players: number) => RaceState, first: Level, second: Level, matches: number): number {
  let won = 0;
  for (let match = 0; match < matches; match++) {
    const random = seeded(match);
    const mine = match % 2;
    let state = create(2);
    while (state.phase !== 'over') state = next(state, state.turn === mine ? first : second, random);
    if (state.winner === mine) won += 1;
  }
  return won;
}

describe('the middle level', () => {
  it('is the player the online referee knows', () => {
    const random = seeded(8);
    let state: RaceState = barsis.createGame(4);
    for (let i = 0; i < 300 && state.phase !== 'over'; i++) {
      if (state.phase === 'move' && !isLudo(state)) expect(chooseRaceMove(state, 'medium')).toEqual(barsis.chooseMove(state));
      state = next(state, 'medium', random);
    }
  });
});

// Dice decide much, so the edge is small and shows over many matches.
describe.each([
  ['لودو', ludo.createGame],
  ['برسيس', barsis.createGame],
])('the levels of %s', (_, create) => {
  it('are each stronger than the one before', () => {
    expect(wins(create, 'easy', 'medium', 200)).toBeLessThan(90);
    expect(wins(create, 'hard', 'medium', 200)).toBeGreaterThan(110);
  });
});

describe('the hard level', () => {
  const onTrack = (pieces: number[][]): ludo.LudoState => ({ ...ludo.createGame(2), pieces, phase: 'move', roll: 3, turn: 0 });

  it('takes a piece it can reach, and does not leave its own where it is taken back', () => {
    // Colour 2 starts half a round on, so its 26th step is the first square.
    const hit = onTrack([[2, 30, -1, -1], [31, -1, -1, -1]]);
    expect(ludo.squareOf(0, 5)).toBe(ludo.squareOf(2, 31));
    expect(chooseRaceMove(hit, 'hard')).toMatchObject({ from: 2, to: 5 });
  });

  it('sees that two throws together bring a piece home', () => {
    const state: barsis.BarsisState = { ...barsis.createGame(2), pieces: [[barsis.KITCHEN, barsis.KITCHEN, barsis.KITCHEN, 77], [-1, -1, -1, 40]], phase: 'move', throws: [2, 4], pool: [2, 4] };
    let at: RaceState = state;
    while (at.phase === 'move' && at.turn === 0) at = next(at, 'hard', () => 0);
    expect(at).toMatchObject({ phase: 'over', winner: 0 });
  });
});
