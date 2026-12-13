import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeMoves, encodeMoves, isOver, newGame, openColumns, play } from './arbaa';

/**
 * The online game is refereed by the server (app/Support/Arbaa/ArbaaRules.php),
 * the offline modes by this module. Both read the same fixture of move lists
 * and must agree on every outcome: tests/Feature/Arbaa/ArbaaRulesParityTest.php
 * is the PHP side of this test.
 *
 * Regenerate the fixture (only when the rules change on purpose) with
 *   UPDATE_ARBAA_PARITY=1 npx vitest run resources/js/Pages/Games/_lib/arbaa.parity.test.ts
 */
const FIXTURE = resolve(__dirname, '../../../../../tests/fixtures/arbaa-parity.json');

interface Case {
  moves: string;
  valid: boolean;
  winner: 1 | 2 | null;
  draw: boolean;
  turn: 1 | 2 | null;
  line: number[];
}

function outcome(moves: string): Case {
  const state = decodeMoves(moves);
  if (!state) return { moves, valid: false, winner: null, draw: false, turn: null, line: [] };
  return {
    moves,
    valid: true,
    winner: state.winner,
    draw: state.draw,
    turn: isOver(state) ? null : state.turn,
    line: [...state.line],
  };
}

/** A small deterministic generator, so the fixture is the same on every run. */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

function buildCases(): Case[] {
  const lists: string[] = [
    '',
    '4',
    '1213141', // vertical, player 1 in column 1
    '1122334', // horizontal, bottom row
    '4545454', // vertical, column 4
    '12233434474', // rising diagonal, player 1
    '143322117271', // falling diagonal, player 2
    '112244553', // a line of five
    '121212343434565656787', // contains an 8: invalid
    '1111111', // seventh disc in a full column
    '56565656', // a move after the win
    '0',
    'abc',
    '1212121212121', // column overflow
    '121212212121343434434343565656656565777777', // a full board, drawn
  ];
  const random = lcg(20261213);
  for (let n = 0; n < 60; n++) {
    let state = newGame();
    const stopAt = Math.floor(random() * 43);
    while (!isOver(state) && state.moves.length < stopAt) {
      const cols = openColumns(state);
      const next = play(state, cols[Math.floor(random() * cols.length)]);
      if (!next) break;
      state = next;
    }
    lists.push(encodeMoves(state.moves));
  }
  return lists.map(outcome);
}

describe('rules parity fixture', () => {
  it('matches the engine on every case', () => {
    const cases = buildCases();
    if (process.env.UPDATE_ARBAA_PARITY) {
      writeFileSync(FIXTURE, `${JSON.stringify(cases, null, 1)}\n`);
    }
    const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Case[];
    expect(fixture.length).toBeGreaterThan(60);
    for (const entry of fixture) expect(outcome(entry.moves)).toEqual(entry);
  });

  it('covers wins for both sides, draws, unfinished and invalid games', () => {
    const fixture = JSON.parse(readFileSync(FIXTURE, 'utf8')) as Case[];
    expect(fixture.some((c) => c.winner === 1)).toBe(true);
    expect(fixture.some((c) => c.winner === 2)).toBe(true);
    expect(fixture.some((c) => c.draw)).toBe(true);
    expect(fixture.some((c) => c.valid && c.turn !== null)).toBe(true);
    expect(fixture.some((c) => !c.valid)).toBe(true);
  });
});
