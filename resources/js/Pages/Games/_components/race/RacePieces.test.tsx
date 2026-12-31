import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as ludo from '../../_lib/ludo';
import { raceView } from '../../_lib/raceView';
import RacePieces from './RacePieces';

/** The buttons on the board, by piece. */
function buttonsOf(state: ludo.LudoState, moves = ludo.legalMoves(state)): Map<string, string> {
  const markup = renderToStaticMarkup(
    <RacePieces game="ludo" from={state} state={state} settled view={raceView('ludo', 4, 0)} moves={moves} onMove={() => undefined} />,
  );
  return new Map([...markup.matchAll(/<button[^>]*data-piece="(\d+)"[^>]*>/g)].map(([button, piece]) => [piece, button]));
}

describe('the pieces of a race board', () => {
  it('can be clicked where they are about to be captured, for they cover the ring', () => {
    // Colour 1 at 44 stands three squares after colour 0's square 2.
    const start: ludo.LudoState = { ...ludo.createGame(4), pieces: [[2, -1, -1, -1], [44, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]] };
    const buttons = buttonsOf(ludo.roll(start, 3));
    expect(buttons.get('0')).not.toContain('disabled');
    expect(buttons.get('4')).not.toMatch(/ disabled=""/);
    // For a screen reader and the keyboard, only the reader's own piece is there to press.
    expect(buttons.get('4')).toContain('aria-disabled="true"');
    expect(buttons.get('4')).toContain('tabindex="-1"');
    expect(buttons.get('5')).toMatch(/ disabled=""/);
  });

  it('do not guess when two pieces could capture the same one', () => {
    const start: ludo.LudoState = { ...ludo.createGame(4), pieces: [[2, 3, -1, -1], [44, -1, -1, -1], [-1, -1, -1, -1], [-1, -1, -1, -1]] };
    const [first, second] = ludo.legalMoves(ludo.roll(start, 3));
    expect(buttonsOf(start, [first, { ...second, to: first.to }]).get('4')).toMatch(/ disabled=""/);
  });
});
