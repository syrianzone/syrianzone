import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { LudoView, RaceGameSlug, RaceMove } from '@/Domain/cards/types';
import { cn } from '@/Lib/utils';
import { playSound } from '../../_lib/gameSounds';
import { PIECES, lostToSixes } from '../../_lib/ludo';
import { thrown } from '../../_lib/raceMotion';
import { homeCounts, isBarsis, poolGroups, type RaceState } from '../../_lib/raceText';
import { raceView } from '../../_lib/raceView';
import { useFocusRescue } from '../../_lib/useFocusRescue';
import type { Says } from '../../_lib/useBanter';
import type { RaceMotion } from '../../_lib/useRaceMotion';
import { useSoundOn } from '../../_lib/useSoundOn';
import type { Mood } from '../table/Face';
import WinBurst from '../table/WinBurst';
import BarsisCloth from './BarsisCloth';
import Die from './Die';
import LudoGlass from './LudoGlass';
import PoolValue from './PoolValue';
import RaceBar from './RaceBar';
import RaceMark from './RaceMark';
import RacePiece from './RacePiece';
import RacePieces from './RacePieces';
import RacePlace, { type RaceSeat } from './RacePlace';
import Shells from './Shells';
import '../table.css';
import '../table/players.css';
import '../match/match.css';
import './race.css';
import './barsis.css';
import './ludo.css';
import './opening.css';

/** With one thing to do, the board does it after the reader has seen it. */
const ONLY_MOVE_MS = 520;

interface RaceTableProps {
  game: RaceGameSlug;
  motion: RaceMotion;
  seats: RaceSeat[];
  /** The reader's seat, or null when watching. */
  mySeat: number | null;
  /** The seat on turn, or null once over. */
  turn: number | null;
  canRoll: boolean;
  moves: RaceMove[];
  onRoll: () => void;
  onMove: (move: RaceMove) => void;
  busy?: boolean;
  /** What a computer player is saying. */
  line?: (Says & { seat: number; sour: boolean }) | null;
  /** How the match ended, by seat. */
  moods?: Mood[];
  /** Online: how much of the turn is left, 1 to 0. */
  fuse?: number;
  /** Online: the seconds the reader has left, in their own place. */
  clock?: React.ReactNode;
  /** The reader's side won. */
  won?: boolean;
  /** Counts the matches played here: the board opens anew for each. */
  match?: number;
  /** On the middle of the board, without hiding it: the way back to a seat the computer took. */
  note?: React.ReactNode;
  /** Over the board: the result. */
  children?: React.ReactNode;
}

/** The board of «لودو» and «برسيس», against the computer and online: the players in its corners, the throw, and the pieces on their way. */
export default function RaceTable({ game, motion, seats, mySeat, turn, canRoll, moves, onRoll, onMove, busy = false, line, moods, fuse, clock, won, match = 0, note, children }: RaceTableProps): React.ReactElement {
  const { from, to: state, settled, count, throws, skip } = motion;
  const viewer = mySeat ?? 0;
  const view = useMemo(() => raceView(game, state.players, viewer), [game, state.players, viewer]);
  /** Until the board has caught up, the turn is still whoever's throw or walk it shows. */
  const acting = settled || !state.last ? turn : state.last.seat;
  // While the computer has the reader's seat, the only thing to press is the way back.
  const free = settled && !busy && mySeat !== null && turn === mySeat && !seats[mySeat].away;

  // «برسيس»: the thrown value to play next; the first that can move, unless another is picked.
  const playable = useMemo(() => [...new Set(moves.map((move) => move.index))], [moves]);
  const [picked, setPicked] = useState<number | null>(null);
  useEffect(() => setPicked(null), [count]);
  const index = picked !== null && playable.includes(picked) ? picked : playable[0];
  const open = free ? moves.filter((move) => move.index === index) : [];

  const kinds = new Set(moves.map((move) => `${Math.floor(move.piece / PIECES)}:${move.from}:${move.index}`));
  const only = free && kinds.size === 1 ? moves[0] : null;
  const played = useRef(0);
  const play = useRef(onMove);
  useEffect(() => {
    play.current = onMove;
  });
  useEffect(() => {
    if (!only || played.current === count) return;
    const timer = window.setTimeout(() => {
      played.current = count;
      play.current(only);
    }, ONLY_MOVE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once for each state of the board, whatever object it comes in
  }, [count, only !== null]);

  useSoundOn(mySeat !== null && acting === mySeat, 'turn');
  const root = useFocusRescue<HTMLDivElement>(['.sz-race__stage']);

  const homes = homeCounts(state);
  const looks = state.pieces.map((_, seat) => view.look(seat));
  const ups = game === 'barsis' && !settled ? thrown(state) : null;
  const pool = isBarsis(state) && !ups ? state.pool : [];
  const roll = isBarsis(state) ? null : ((state as LudoView).last?.roll ?? 6);
  const mayRoll = free && canRoll;
  const sixes = !isBarsis(state) && !settled && lostToSixes(state);
  useSoundOn(roll === null ? 0 : throws, 'dice', { value: roll ?? 0 });
  useEffect(() => playSound('open'), [match]);
  const moodOf = (seat: number): Mood => (line?.seat === seat ? (line.sour ? 'sad' : 'happy') : (moods?.[seat] ?? 'calm'));

  return (
    <div ref={root} className="flex h-full select-none flex-col">
      <RaceBar game={game} state={state} seats={seats} view={view} viewer={viewer} />
      <div className={cn('sz-race', `sz-race--${game}`, throws > 0 && 'sz-race--thrown')} dir="ltr">
        <div className="sz-race__stage" onClick={settled ? undefined : skip}>
          {game === 'ludo' && <div className="sz-race__light" aria-hidden="true" />}
          <div key={match} className="sz-board">
            {isBarsis(state) ? (
              <BarsisCloth mine={view.look(viewer)} played={looks} />
            ) : (
              <LudoGlass mine={view.look(viewer)} played={looks} lit={acting === null ? null : view.look(acting)} />
            )}
            <RacePieces game={game} from={from} state={state} settled={settled} view={view} moves={open} onMove={onMove} />
            {ups && <Shells key={count} ups={ups} />}
          </div>

          {seats.map((seat, i) => (
            <RacePlace
              key={`${match}:${i}`}
              game={game}
              seat={seat}
              look={looks[i]}
              corner={view.corner(i)}
              home={homes[i]}
              turn={acting === i}
              mood={moodOf(i)}
              says={line?.seat === i ? line : undefined}
              // The time is that of whoever is on turn, not of the player whose move the board still shows.
              fuse={acting === i && turn === i ? fuse : undefined}
              clock={acting === i && turn === i && i === mySeat ? clock : undefined}
              values={i === mySeat || acting !== i ? undefined : pool}
            />
          ))}

          {roll !== null && acting !== null && (
            <button
              type="button"
              className={cn('sz-race__throw sz-die', `sz-die--${view.corner(acting)}`, mayRoll && 'sz-die--ready')}
              disabled={!mayRoll}
              aria-label={mayRoll ? 'رمية النرد' : `النرد: ${roll}`}
              onClick={onRoll}
            >
              <Die value={roll} throws={throws} />
            </button>
          )}
          {game === 'barsis' && !children && (
            <div className="sz-race__keys" data-focus-group="keys" dir="rtl">
              {/* First, for a table saved under older rules can hold values that no longer move. */}
              {mayRoll ? (
                <button type="button" className="sz-tbl__go sz-race__shells" onClick={onRoll}>
                  <RaceMark game={game} />
                  رمية
                </button>
              ) : pool.length > 0 && acting === mySeat ? (
                poolGroups(pool).map(({ value, index: i, count: left }) => (
                  <button
                    key={value}
                    type="button"
                    disabled={!free || !playable.includes(i)}
                    aria-pressed={i === index}
                    onClick={() => setPicked(i)}
                    className={cn('sz-value', i === index && 'sz-value--picked')}
                  >
                    <PoolValue value={value} count={left} />
                  </button>
                ))
              ) : (
                acting !== null && acting !== mySeat && <p>دور {seats[acting].name}</p>
              )}
            </div>
          )}

          {/* The live region says it in full. */}
          {sixes && !note && (
            <p className="sz-race__note sz-race__note--sixes" dir="rtl" aria-hidden="true">
              ثالث ستة، راح الدور
            </p>
          )}
          {note && (
            <div className="sz-race__note" dir="rtl">
              {note}
            </div>
          )}
          {children && (
            <div className="sz-end__panel" dir="rtl">
              {won && <WinBurst marks={looks.map((look) => <RacePiece key={look} game={game} look={look} />)} />}
              {children}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
