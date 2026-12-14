import React, { useCallback, useMemo, useState } from 'react';
import { RotateCcw } from 'lucide-react';

import type { RaceGameSlug, RaceMove } from '@/Domain/cards/types';
import { cn } from '@/Lib/utils';
import * as barsis from '../../_lib/barsis';
import * as ludo from '../../_lib/ludo';
import { isBarsis, type RaceState } from '../../_lib/raceText';
import HeaderButton from '../HeaderButton';
import HeaderPortal from '../HeaderPortal';
import { useComputerMove } from '../useComputerMove';
import RacePlay from './RacePlay';

const HUMAN = 0;

/** A fair random number in [0, 1) from the browser's crypto source when there is one. */
function random(): number {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
  }
  return Math.random();
}

function create(game: RaceGameSlug, players: number): RaceState {
  return game === 'barsis' ? barsis.createGame(players) : ludo.createGame(players);
}

function rollFor(state: RaceState): RaceState {
  return isBarsis(state) ? barsis.roll(state, barsis.drawThrows(random)) : ludo.roll(state, 1 + Math.floor(random() * 6));
}

function moveFor(state: RaceState, move: RaceMove): RaceState {
  return isBarsis(state) ? barsis.move(state, move.piece, move.index) : ludo.move(state, move.piece);
}

function legalFor(state: RaceState): RaceMove[] {
  return isBarsis(state) ? barsis.legalMoves(state) : ludo.legalMoves(state);
}

const SIZES: Record<RaceGameSlug, number[]> = { ludo: [2, 3, 4], barsis: [2, 4] };

/**
 * «لودو» or «برسيس» against the computer on this device: the person plays
 * seat 0, the computer every other seat (and, in Barsis with four, the
 * person's partner too). The dice come from the browser here; online, the
 * server throws them.
 */
export default function RaceOffline({ game }: { game: RaceGameSlug }) {
  const [players, setPlayers] = useState(game === 'barsis' ? 2 : 4);
  const [state, setState] = useState<RaceState>(() => create(game, players));

  const restart = useCallback(
    (count: number) => {
      setPlayers(count);
      setState(create(game, count));
    },
    [game],
  );

  const over = state.phase === 'over';
  const computerTurn = !over && state.turn !== HUMAN ? state : null;
  useComputerMove(computerTurn, () => {
    setState((current) => {
      if (current.phase === 'over' || current.turn === HUMAN) return current;
      if (current.phase === 'roll') return rollFor(current);
      const choice = isBarsis(current) ? barsis.chooseMove(current) : ludo.chooseMove(current);
      return choice ? moveFor(current, choice) : current;
    });
  });

  const myTurn = !over && state.turn === HUMAN;
  const moves = useMemo(() => (myTurn ? legalFor(state) : []), [myTurn, state]);
  const teams = game === 'barsis' && players === 4;
  const seats = Array.from({ length: players }, (_, seat) => ({
    name: seat === HUMAN ? 'أنت' : teams && seat === 2 ? 'شريكك (الحاسوب)' : `الحاسوب ${seat}`,
    bot: seat !== HUMAN,
  }));

  const winner = state.winner;
  const won = winner !== null && (isBarsis(state) ? winner === barsis.unitOf(players, HUMAN) : winner === HUMAN);

  return (
    <>
      <HeaderPortal>
        <HeaderButton icon={RotateCcw} onClick={() => restart(players)} title="ابدأ لعبة جديدة">
          لعبة جديدة
        </HeaderButton>
      </HeaderPortal>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
        <div className="flex flex-wrap items-center justify-center gap-2 text-sm">
          <span id={`${game}-players`} className="font-bold">
            عدد اللاعبين
          </span>
          <div role="group" aria-labelledby={`${game}-players`} className="flex gap-1 rounded-xl border border-border bg-background p-1">
            {SIZES[game].map((count) => (
              <button
                key={count}
                type="button"
                aria-pressed={players === count}
                onClick={() => restart(count)}
                className={cn(
                  'min-h-9 rounded-lg px-3 text-xs font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  players === count ? 'bg-secondary text-secondary-foreground' : 'text-muted-foreground hover:bg-accent',
                )}
              >
                {game === 'barsis' && count === 4 ? '4 (فريقان)' : count}
              </button>
            ))}
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {over ? (won ? 'فزت!' : 'فاز الحاسوب.') : myTurn ? 'دورك' : ''}
        </p>
        <RacePlay
          state={state}
          seats={seats}
          mySeat={HUMAN}
          turn={over ? null : state.turn}
          canRoll={myTurn && state.phase === 'roll'}
          moves={moves}
          onRoll={() => setState((s) => (s.phase === 'roll' && s.turn === HUMAN ? rollFor(s) : s))}
          onMove={(move) => setState((s) => (s.turn === HUMAN ? moveFor(s, move) : s))}
          teams={teams}
          footer={
            over ? (
              <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 text-center">
                <p className="text-lg font-black text-primary">{won ? (teams ? 'فزتم!' : 'فزت!') : 'فاز الحاسوب هذه المرة.'}</p>
                <button
                  type="button"
                  onClick={() => restart(players)}
                  className="mt-3 min-h-11 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  لعبة جديدة
                </button>
              </div>
            ) : undefined
          }
        />
      </div>
    </>
  );
}
