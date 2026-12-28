import React from 'react';
import type { CardAction, CardTable, RaceGameSlug } from '@/Domain/cards/types';
import { AWAY_TEXT, TURN_MS, unitOf } from '../../_lib/cardOnline';
import { homeCounts, tableNames, type RaceState } from '../../_lib/raceText';
import { raceView } from '../../_lib/raceView';
import { useRaceMotion } from '../../_lib/useRaceMotion';
import { useSoundOn } from '../../_lib/useSoundOn';
import { MatchResult, TurnClock, viewerWon } from '../cards/OnlineActions';
import OnlineFoot from '../cards/OnlineFoot';
import type { Mood } from '../table/Face';
import RaceStandings from './RaceStandings';
import RaceTable from './RaceTable';

interface OnlineRaceTableProps {
  table: CardTable;
  busy: boolean;
  timeLeft: number | null;
  syncError: boolean;
  signedIn: boolean;
  send: (action: CardAction) => void;
  /** Take the seat back from the computer. */
  reclaim: () => void;
}

/** A running or finished «لودو» or «برسيس» table online. The server throws, and is the referee. */
export default function OnlineRaceTable({ table, busy, timeLeft, syncError, signedIn, send, reclaim }: OnlineRaceTableProps): React.ReactElement {
  const { my_seat: me, legal, result, seats } = table;
  const game = table.game as RaceGameSlug;
  const state = table.state as RaceState;
  const motion = useRaceMotion(state, table.step);
  const active = table.status === 'active';
  /** The last piece gets home before the result covers the board. */
  const over = !active && motion.settled;
  const won = over && viewerWon(table);
  const names = tableNames(table).map((name, seat) => (seat === me ? 'أنت' : name));
  const { look } = raceView(game, seats.length, me ?? 0);
  const homes = homeCounts(state);
  const winners = seats.map(({ seat }) => result?.winner === unitOf(table, seat));
  useSoundOn(over && me !== null && !!result && !won, 'loss');

  return (
    <div className="flex h-full flex-col">
      <div className="min-h-0 flex-1">
        <RaceTable
          game={game}
          motion={motion}
          seats={seats.map(({ seat, bot, away }) => ({
            name: names[seat],
            face: bot ? seat : undefined,
            me: seat === me,
            partner: table.teams && me !== null && seat === (me + 2) % 4,
            ours: table.teams && me !== null && seat % 2 === me % 2,
            away,
          }))}
          mySeat={me}
          turn={active ? table.turn : null}
          canRoll={!!legal?.roll}
          moves={legal?.moves ?? []}
          busy={busy}
          onRoll={() => send({ type: 'roll' })}
          onMove={({ piece, index }) => send({ type: 'move', piece, index })}
          fuse={timeLeft === null ? undefined : timeLeft / TURN_MS}
          clock={<TurnClock ms={timeLeft} />}
          moods={over && result ? winners.map((happy): Mood => (happy ? 'happy' : 'sad')) : undefined}
          won={won}
          note={
            active && me !== null && seats[me].away ? (
              <>
                <p>{AWAY_TEXT}</p>
                <button type="button" onClick={reclaim} disabled={busy} className="sz-tbl__go">
                  رجعت، أكمل اللعب
                </button>
              </>
            ) : undefined
          }
        >
          {over && (
            <MatchResult table={table}>
              {result && <RaceStandings game={game} rows={seats.map(({ seat }) => ({ name: names[seat], look: look(seat), home: homes[seat], won: winners[seat] }))} />}
            </MatchResult>
          )}
        </RaceTable>
      </div>
      <OnlineFoot table={table} signedIn={signedIn} syncError={syncError} />
    </div>
  );
}
