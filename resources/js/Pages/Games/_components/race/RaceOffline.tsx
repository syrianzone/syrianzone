import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { RaceGameSlug, RaceMove } from '@/Domain/cards/types';
import * as barsis from '../../_lib/barsis';
import { TABLE_NAMES } from '../../_lib/cast';
import { LEVELS, type Level } from '../../_lib/levels';
import * as ludo from '../../_lib/ludo';
import { raceCast, raceNews, raceResult } from '../../_lib/raceEnd';
import { chooseRaceMove } from '../../_lib/raceLevels';
import { raceEndTalk, raceTalk, readerWon } from '../../_lib/raceTalk';
import { homeCounts, isBarsis, type RaceState } from '../../_lib/raceText';
import { useBanter, useImpatience } from '../../_lib/useBanter';
import { useMatchRecord } from '../../_lib/useMatchRecord';
import { useRaceMotion } from '../../_lib/useRaceMotion';
import { useSoundOn } from '../../_lib/useSoundOn';
import { useStart } from '../../_lib/useStart';
import MatchEnd from '../match/MatchEnd';
import type { GuideStep } from '../start/GuideSteps';
import StartGuide from '../start/StartGuide';
import type { Mood } from '../table/Face';
import ModeSwitch from '../table/ModeSwitch';
import TableMenu from '../table/TableMenu';
import { useComputerMove } from '../useComputerMove';
import RaceMark from './RaceMark';
import RaceStandings from './RaceStandings';
import RaceTable from './RaceTable';

const HUMAN = 0;
/** The board already shows every throw and step, so the computer only takes a breath. */
const BREATH_MS = { min: 220, more: 260 };
const breath = (): number => BREATH_MS.min + Math.random() * BREATH_MS.more;

/** A fair random number in [0, 1) from the browser's crypto source when there is one. */
function random(): number {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    return crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32;
  }
  return Math.random();
}

const create = (game: RaceGameSlug, players: number): RaceState => (game === 'barsis' ? barsis.createGame(players) : ludo.createGame(players));

const rollFor = (state: RaceState): RaceState =>
  isBarsis(state) ? barsis.roll(state, barsis.drawThrows(random)) : ludo.roll(state, 1 + Math.floor(random() * 6));

const moveFor = (state: RaceState, move: RaceMove): RaceState => (isBarsis(state) ? barsis.move(state, move.piece, move.index) : ludo.move(state, move.piece));

const legalFor = (state: RaceState): RaceMove[] => (isBarsis(state) ? barsis.legalMoves(state) : ludo.legalMoves(state));

/** The partner across the cloth of «برسيس»: the level is that of the other two, and his own play never changes. */
const isPartner = (state: RaceState): boolean => isBarsis(state) && state.players === 4 && state.turn === 2;

/** The computer throws, or plays the move its level sees. */
function computerPlay(state: RaceState, level: Level): RaceState {
  if (state.phase === 'over' || state.turn === HUMAN) return state;
  if (state.phase === 'roll') return rollFor(state);
  const choice = chooseRaceMove(state, isPartner(state) ? 'medium' : level);
  return choice ? moveFor(state, choice) : state;
}

const SIZES: Record<RaceGameSlug, { value: number; label: string }[]> = {
  ludo: [
    { value: 2, label: 'اثنان' },
    { value: 3, label: 'ثلاثة' },
    { value: 4, label: 'أربعة' },
  ],
  barsis: [
    { value: 2, label: 'اثنان' },
    { value: 4, label: 'فريقان' },
  ],
};

/** «لودو» or «برسيس» against the computer on this device: the reader has seat 0, and in «برسيس» with four a partner across the board. */
export default function RaceOffline({ game, steps }: { game: RaceGameSlug; steps: readonly GuideStep[] }): React.ReactElement {
  const start = useStart(game);
  const [state, setState] = useState<RaceState>(() => create(game, game === 'barsis' ? 2 : 4));
  const motion = useRaceMotion(state);
  const { settled } = motion;
  const [record, finish] = useMatchRecord(game);
  const [announcement, setAnnouncement] = useState('');
  const [match, setMatch] = useState(0);

  const { players } = state;
  const over = state.phase === 'over' && settled;
  const won = over && readerWon(state);
  const cast = useMemo(() => raceCast(state), [state]);
  const { line, lastWord, say } = useBanter(cast);
  const names = cast.map((face) => TABLE_NAMES[face]);
  const myTurn = state.phase !== 'over' && state.turn === HUMAN;
  const moves = useMemo(() => (myTurn ? legalFor(state) : []), [myTurn, state]);
  const teams = game === 'barsis' && players === 4;

  useComputerMove(settled && !myTurn && !over && !start.held ? state : null, () => setState((current) => computerPlay(current, start.level)), { delay: breath });

  /** The state the last words were about; none yet in a new match. */
  const told = useRef<RaceState | null>(null);
  useEffect(() => {
    if (!settled || told.current === state) return;
    const text = told.current ? raceNews(told.current, state, names) : '';
    told.current = state;
    if (text) setAnnouncement(text);
    const ended = state.phase === 'over';
    say(ended ? raceEndTalk(state) : raceTalk(state), ended);
    if (ended) finish(readerWon(state) ? 'win' : 'loss');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the names only change with the number of players, in a new state
  }, [settled, state, say, finish]);
  useImpatience(settled && myTurn && !start.held, say, teams ? [1, 2, 3] : cast.slice(1).map((_, i) => i + 1));
  useSoundOn(over && !won, 'loss');

  const restart = (count: number): void => {
    told.current = null;
    setMatch((played) => played + 1);
    setState(create(game, count));
  };

  const homes = homeCounts(state);
  const moods = over
    ? cast.map((_, seat): Mood => (state.winner === (isBarsis(state) ? barsis.unitOf(players, seat) : seat) ? 'happy' : 'sad'))
    : undefined;
  const { title, result } = raceResult(state);

  return (
    <>
      <div role="status" className="sr-only">
        {announcement}
      </div>
      <StartGuide start={start} steps={steps}>
        <ModeSwitch label="عدد اللاعبين" options={SIZES[game]} value={players} onChange={restart} />
      </StartGuide>
      <TableMenu
        scores={cast.map((_, seat) => ({ label: names[seat], value: `${homes[seat]}/${ludo.PIECES}`, ours: seat === HUMAN || (teams && seat === 2) }))}
        stats={record.stats}
        onNew={() => restart(players)}
      >
        <ModeSwitch label="عدد اللاعبين" options={SIZES[game]} value={players} onChange={restart} />
        <ModeSwitch label="مستوى الحاسوب" options={LEVELS} value={start.level} onChange={start.setLevel} />
      </TableMenu>
      <RaceTable
        game={game}
        motion={motion}
        seats={cast.map((face, seat) => ({ name: names[seat], face: seat === HUMAN ? undefined : face, me: seat === HUMAN, partner: teams && seat === 2, ours: teams && seat % 2 === 0 }))}
        mySeat={HUMAN}
        turn={state.phase === 'over' ? null : state.turn}
        canRoll={myTurn && state.phase === 'roll'}
        moves={moves}
        onRoll={() => setState((current) => (current.phase === 'roll' && current.turn === HUMAN ? rollFor(current) : current))}
        onMove={(move) => setState((current) => (current.phase === 'move' && current.turn === HUMAN ? moveFor(current, move) : current))}
        line={line}
        moods={moods}
        won={won}
        match={match}
      >
        {over && (
          <MatchEnd
            title={title}
            record={record}
            line={lastWord && { ...lastWord, seat: cast[lastWord.seat] }}
            result={result}
            mark={<RaceMark game={game} />}
            onAgain={() => restart(players)}
          >
            <RaceStandings
              game={game}
              rows={cast.map((look, seat) => ({ name: names[seat], look, home: homes[seat], won: moods?.[seat] === 'happy' }))}
            />
          </MatchEnd>
        )}
      </RaceTable>
    </>
  );
}
