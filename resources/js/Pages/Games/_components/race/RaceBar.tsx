import React, { type CSSProperties } from 'react';
import type { RaceGameSlug } from '@/Domain/cards/types';
import { bothNames } from '../../_lib/cast';
import { PIECES } from '../../_lib/ludo';
import { homeCounts, isBarsis, type RaceState } from '../../_lib/raceText';
import { progressOf, type RaceView } from '../../_lib/raceView';
import { ScorePortal } from '../HeaderPortal';
import BarScore from '../table/BarScore';
import RacePiece from './RacePiece';
import type { RaceSeat } from './RacePlace';

interface RaceBarProps {
  game: RaceGameSlug;
  state: RaceState;
  seats: RaceSeat[];
  view: RaceView;
  /** The seat the board is turned to. */
  viewer: number;
}

/** The race in one line above the board: a piece for every player, as far along as their four are together. */
export default function RaceBar({ game, state, seats, view, viewer }: RaceBarProps): React.ReactElement {
  const homes = homeCounts(state);
  const teams = isBarsis(state) && state.players === 4;
  const sideOf = (seat: number): number[] => (teams ? [seat, (seat + 2) % 4] : [seat]);
  const nameOf = (seat: number): string => sideOf(seat).map((i) => seats[i].name).reduce(bothNames);
  const homeOf = (seat: number): React.ReactElement => {
    const side = sideOf(seat);
    return (
      <bdi dir="ltr">
        {side.reduce((sum, i) => sum + homes[i], 0)}/{side.length * PIECES}
      </bdi>
    );
  };
  // Two sides face each other across the line; with more, their places around the board say it.
  const rival = teams || state.players === 2 ? (viewer + 1) % state.players : null;
  const way = state.pieces.map((_, i) => (viewer + i) % state.players).map((seat) => ({ seat, far: progressOf(state, seat) }));
  return (
    <ScorePortal>
      <div className="sz-bar sz-bar--race">
        <BarScore label={teams && seats[viewer].me ? 'لنا' : nameOf(viewer)} value={homeOf(viewer)} lamp />
        <div className="sz-way" aria-hidden="true">
          {way.map(({ seat, far }, i) => (
            <span
              key={seat}
              className="sz-way__piece"
              style={{ '--p': far, '--beside': way.slice(0, i).filter((other) => Math.abs(other.far - far) < 0.04).length, zIndex: state.players - i } as CSSProperties}
            >
              <RacePiece game={game} look={view.look(seat)} />
            </span>
          ))}
        </div>
        {rival !== null && <BarScore label={teams && seats[viewer].me ? 'لهم' : nameOf(rival)} value={homeOf(rival)} />}
      </div>
    </ScorePortal>
  );
}
