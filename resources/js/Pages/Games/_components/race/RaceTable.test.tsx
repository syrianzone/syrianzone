import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import * as barsis from '../../_lib/barsis';
import { still } from '../../_lib/raceMotion';
import RaceTable from './RaceTable';

/** The keys under the cloth, for the reader in seat 0. */
function keysOf(state: barsis.BarsisState, canRoll: boolean): string {
  const markup = renderToStaticMarkup(
    <RaceTable
      game="barsis"
      motion={{ ...still(state, state), skip: () => undefined }}
      seats={[{ name: 'أنت', me: true }, { name: 'هادي' }]}
      mySeat={0}
      turn={0}
      canRoll={canRoll}
      moves={barsis.legalMoves(state)}
      onRoll={() => undefined}
      onMove={() => undefined}
    />,
  );
  return markup.slice(markup.indexOf('sz-race__keys'));
}

describe('the keys of a «برسيس» table', () => {
  it('offer the throw when the server does, though values of the last one are left', () => {
    // Saved before a rule closed its last move: nobody is on the cloth, and a two brings nobody in.
    const stuck: barsis.BarsisState = { ...barsis.createGame(2), phase: 'move', pool: [2] };
    expect(barsis.legalMoves(stuck)).toEqual([]);
    const keys = keysOf(stuck, true);
    expect(keys).toContain('sz-race__shells');
    expect(keys).not.toContain('sz-value');
  });

  it('offer the values while one of them can be played', () => {
    const state = barsis.createGame(2);
    const thrown: barsis.BarsisState = { ...state, phase: 'move', pool: [barsis.KHAL] };
    expect(barsis.legalMoves(thrown)).not.toEqual([]);
    const keys = keysOf(thrown, false);
    expect(keys).toContain('sz-value');
    expect(keys).not.toContain('sz-race__shells');
  });
});
