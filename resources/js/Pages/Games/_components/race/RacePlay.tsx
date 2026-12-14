import React, { useEffect, useMemo, useState } from 'react';
import { Bot, Dices } from 'lucide-react';

import type { RaceMove } from '@/Domain/cards/types';
import { cn } from '@/Lib/utils';
import { formatCountdown } from '../../_lib/arbaaOnline';
import { armOf, SHELLS, type BarsisState } from '../../_lib/barsis';
import { colorOf, PIECES, type LudoState } from '../../_lib/ludo';
import { eventText, homeCounts, isBarsis, poolLabel, throwLabel, type RaceState } from '../../_lib/raceText';
import BarsisBoard from './BarsisBoard';
import { RACE_COLORS } from './colors';
import LudoBoard from './LudoBoard';
import './race.css';

export interface RaceSeat {
  name: string;
  bot: boolean;
  away?: boolean;
}

interface Props {
  state: RaceState;
  seats: RaceSeat[];
  /** The viewer's seat, or null for a spectator. */
  mySeat: number | null;
  /** The seat on turn, or null once over. */
  turn: number | null;
  canRoll: boolean;
  moves: RaceMove[];
  onRoll: () => void;
  onMove: (move: RaceMove) => void;
  busy?: boolean;
  /** Time left for the player on turn, when it is a person. */
  timeLeft?: number | null;
  /** Shown under the dice instead of the roll button (the result, a seat taken over, whose turn it is). */
  footer?: React.ReactNode;
  /** Partners facing each other (Barsis with four). */
  teams?: boolean;
}

function seatColor(state: RaceState, seat: number): number {
  return isBarsis(state) ? armOf(state.players, seat) : colorOf(state.players, seat);
}

/** A die face, pips drawn. */
function Die({ value }: { value: number }) {
  const pips: Record<number, [number, number][]> = {
    1: [[2, 2]],
    2: [
      [1, 1],
      [3, 3],
    ],
    3: [
      [1, 1],
      [2, 2],
      [3, 3],
    ],
    4: [
      [1, 1],
      [3, 1],
      [1, 3],
      [3, 3],
    ],
    5: [
      [1, 1],
      [3, 1],
      [2, 2],
      [1, 3],
      [3, 3],
    ],
    6: [
      [1, 1],
      [3, 1],
      [1, 2],
      [3, 2],
      [1, 3],
      [3, 3],
    ],
  };
  return (
    <svg viewBox="0 0 4 4" className="h-10 w-10 shrink-0" role="img" aria-label={`النرد: ${value}`}>
      <rect x="0.1" y="0.1" width="3.8" height="3.8" rx="0.7" className="fill-card stroke-foreground" strokeWidth="0.15" />
      {(pips[value] ?? []).map(([x, y], i) => (
        <circle key={i} cx={x} cy={y} r="0.38" className="fill-foreground" />
      ))}
    </svg>
  );
}

/** Six cowries for one throw: mouths up show the slit. */
function Shells({ up }: { up: number }) {
  return (
    <span className="flex gap-0.5" role="img" aria-label={throwLabel(up)}>
      {Array.from({ length: SHELLS }, (_, i) => (
        <svg key={i} viewBox="0 0 10 14" className="h-5 w-4">
          <ellipse cx="5" cy="7" rx="4.3" ry="6.3" className={i < up ? 'fill-amber-100 stroke-amber-700' : 'fill-amber-300 stroke-amber-700'} strokeWidth="0.9" />
          {i < up && <path d="M5 2.2V11.8" className="stroke-amber-900" strokeWidth="1.3" strokeLinecap="round" />}
        </svg>
      ))}
    </span>
  );
}

/**
 * The play surface of «لودو» and «برسيس», offline and online alike: the seats,
 * the board, the dice or the shells and, in Barsis, the values thrown this
 * turn to spend one at a time.
 */
export default function RacePlay({ state, seats, mySeat, turn, canRoll, moves, onRoll, onMove, busy, timeLeft, footer, teams }: Props) {
  const barsis = isBarsis(state);
  const homes = homeCounts(state);
  const names = seats.map((s) => s.name);

  // Barsis: which thrown value to play. The first one that can move, unless chosen.
  const indexes = useMemo(() => [...new Set(moves.map((m) => m.index))], [moves]);
  const [chosen, setChosen] = useState<number | null>(null);
  const movesKey = moves.map((m) => `${m.piece}:${m.index}`).join(',');
  useEffect(() => setChosen(null), [movesKey]);
  const index = chosen !== null && indexes.includes(chosen) ? chosen : (indexes[0] ?? null);
  const shown = barsis ? moves.filter((m) => m.index === index) : moves;

  const myTurn = mySeat !== null && turn === mySeat;
  const last = eventText(state, names);
  const ludoRoll = !barsis ? (state as LudoState).last?.roll ?? null : null;
  const throws = barsis ? (state as BarsisState).throws : [];

  return (
    <div className="flex flex-col items-center gap-3">
      <ul className="flex w-full flex-wrap justify-center gap-1.5" aria-label="اللاعبون">
        {seats.map((seat, i) => {
          const onTurn = turn === i;
          return (
            <li
              key={i}
              className={cn(
                'flex min-w-0 items-center gap-1.5 rounded-xl border bg-card px-2.5 py-1.5 text-xs',
                onTurn ? 'border-primary ring-2 ring-primary/40' : 'border-border',
              )}
            >
              <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: RACE_COLORS[seatColor(state, i)] }} aria-hidden="true" />
              {seat.bot && <Bot className="h-3 w-3 shrink-0 text-muted-foreground" aria-hidden />}
              <span dir="auto" className="max-w-[7rem] truncate font-bold">
                {seat.name}
              </span>
              {teams && <span className="text-muted-foreground">{i % 2 === 0 ? 'ف١' : 'ف٢'}</span>}
              <span className="tabular-nums text-muted-foreground" title="القطع الواصلة">
                {homes[i]}/{PIECES}
              </span>
              {seat.away && <span className="text-muted-foreground">غائب</span>}
              {onTurn && timeLeft != null && !seat.bot && !seat.away && (
                <span dir="ltr" className={cn('font-mono tabular-nums', timeLeft < 10_000 ? 'font-bold text-destructive' : 'text-muted-foreground')}>
                  {formatCountdown(timeLeft)}
                </span>
              )}
            </li>
          );
        })}
      </ul>

      {barsis ? (
        <BarsisBoard state={state as BarsisState} moves={shown} onMove={onMove} disabled={busy || !myTurn} />
      ) : (
        <LudoBoard state={state as LudoState} moves={shown} onMove={onMove} disabled={busy || !myTurn} />
      )}

      <div className="flex w-full max-w-[34rem] flex-col items-center gap-2 text-sm">
        <p className="min-h-[1.25rem] text-center text-xs text-muted-foreground" aria-hidden="true">
          {last}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          {!barsis && ludoRoll !== null && <Die value={ludoRoll} />}
          {barsis && throws.length > 0 && (
            <div className="flex flex-col items-center gap-1">
              {throws.map((up, i) => (
                <span key={i} className="flex items-center gap-2 text-xs">
                  <Shells up={up} />
                  <span className="font-bold">{throwLabel(up)}</span>
                </span>
              ))}
            </div>
          )}
          {canRoll && !footer && (
            <button
              type="button"
              onClick={onRoll}
              disabled={busy}
              className="flex min-h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-primary-foreground shadow-sm transition-opacity hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              <Dices className="h-5 w-5" aria-hidden />
              {barsis ? 'ارمِ الودع' : 'ارمِ النرد'}
            </button>
          )}
        </div>
        {barsis && (state as BarsisState).pool.length > 0 && (
          <div className="flex flex-wrap items-center justify-center gap-1.5" role="group" aria-label="القيم المرمية لهذا الدور">
            <span className="text-xs font-bold">العب بـ:</span>
            {(state as BarsisState).pool.map((value, i, pool) => {
              // Equal values are interchangeable: the rules offer the first of them.
              const first = pool.indexOf(value);
              const playable = myTurn && indexes.includes(first);
              return (
                <button
                  key={i}
                  type="button"
                  disabled={!playable || busy}
                  aria-pressed={playable && first === index && i === first}
                  onClick={() => setChosen(first)}
                  className={cn(
                    'min-h-9 min-w-9 rounded-lg border px-2 text-sm font-bold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    playable && i === index ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-card',
                    !playable && 'opacity-50',
                  )}
                >
                  {poolLabel(value)}
                </button>
              );
            })}
          </div>
        )}
        {myTurn && moves.length > 0 && !footer && (
          <p className="text-xs text-muted-foreground">
            {barsis ? 'اختر القيمة ثم اضغط على حجر مضيء.' : 'اضغط على قطعة مضيئة لتحريكها.'}
          </p>
        )}
        {footer}
      </div>
    </div>
  );
}
