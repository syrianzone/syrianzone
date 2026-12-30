import React from 'react';
import { Send, Undo2 } from 'lucide-react';
import { SWEET_NAME, type Player } from '../_lib/arbaa';
import { castName } from '../_lib/cast';
import { outcomeFor, type DuelMode } from '../_lib/duelMatch';
import { LEVELS } from '../_lib/levels';
import { useArbaa } from '../_lib/useArbaa';
import { useFocusRescue } from '../_lib/useFocusRescue';
import { useSoundOn } from '../_lib/useSoundOn';
import { ScorePortal } from './HeaderPortal';
import ArbaaBoard from './arbaa/ArbaaBoard';
import ArbaaEnd from './arbaa/ArbaaEnd';
import { Disc } from './arbaa/Disc';
import { ARBAA_STEPS } from './arbaa/guide';
import DuelPlate from './duel/DuelPlate';
import RivalTrack from './duel/RivalTrack';
import StartGuide from './start/StartGuide';
import BarScore from './table/BarScore';
import type { Mood } from './table/Face';
import ModeSwitch from './table/ModeSwitch';
import TableMenu from './table/TableMenu';
import './table.css';
import './table/players.css';
import './match/match.css';

const MODES: { value: DuelMode; label: string }[] = [
  { value: 'computer', label: 'ضد الحاسوب' },
  { value: 'friend', label: 'مع صديق' },
];

/** «الأربعة تربح» on this device: a tin of sweets between the reader and whoever sits across. */
export default function Arbaa(): React.ReactElement {
  const table = useArbaa();
  const { game, sitting, face, start, over, ended, canMove, line, record } = table;
  const { mode, human, tally } = sitting;
  const friends = mode === 'friend';
  const near: Player = friends ? 1 : human;
  const far: Player = near === 1 ? 2 : 1;
  const outcome = friends || !over ? null : outcomeFor(game.winner, human);
  const mood: Mood = outcome === 'win' ? 'sad' : outcome === 'loss' ? 'happy' : 'calm';
  const names = friends ? [SWEET_NAME[1], SWEET_NAME[2]] : ['أنت', castName(face)];
  /** The computer players share one tally: they take turns across the board. */
  const others = friends ? SWEET_NAME[2] : 'الشباب';
  const root = useFocusRescue<HTMLDivElement>(['.sz-end__keys', '.sz-tin__columns']);
  useSoundOn(outcome === 'loss', 'loss');
  useSoundOn(game.draw, 'draw');

  return (
    <>
      <div role="status" className="sr-only">
        {table.announcement}
      </div>
      <StartGuide start={start} steps={ARBAA_STEPS} levelled={!friends} />
      <TableMenu
        scores={[
          { label: names[0], value: tally[0], ours: true },
          { label: others, value: tally[1] },
        ]}
        stats={record.stats}
        onNew={() => table.startOver()}
      >
        <ModeSwitch options={MODES} value={mode} onChange={table.startOver} />
        {!friends && <ModeSwitch label="مستوى الحاسوب" options={LEVELS} value={start.level} onChange={start.setLevel} />}
      </TableMenu>
      <ScorePortal>
        <div className="sz-bar">
          <BarScore label={names[0]} value={tally[0]} lamp />
          {friends ? <span /> : <RivalTrack sitting={sitting} mark={<Disc player={human} />} onChoose={table.choose} />}
          <BarScore label={others} value={tally[1]} />
        </div>
      </ScorePortal>
      <div ref={root} className="sz-duel__table">
        <div className="sz-duel__stage sz-arbaa" inert={ended}>
          <DuelPlate
            key={friends ? 'friend' : face}
            side="far"
            name={names[1]}
            mark={<Disc player={far} />}
            face={friends ? undefined : face}
            mood={mood}
            turn={!over && game.turn === far}
            says={ended ? undefined : (line ?? undefined)}
          />
          <div className="sz-duel__board">
            <ArbaaBoard state={game} playable={canMove} onDrop={table.drop} previewPlayer={friends ? undefined : human} />
          </div>
          <DuelPlate side="near" name={names[0]} mark={<Disc player={near} />} turn={!over && game.turn === near} />
          <div className="sz-duel__keys">
            {friends && (
              <button type="button" onClick={() => void table.share()} className="sz-duel__key">
                <Send className="size-5" aria-hidden="true" />
                أرسل الرابط
              </button>
            )}
            <button type="button" onClick={table.takeBack} disabled={!table.canUndo} className="sz-duel__key" aria-label="تراجع عن آخر حركة">
              <Undo2 className="size-5" aria-hidden="true" />
              {!friends && 'تراجع'}
            </button>
          </div>
        </div>
        {ended && <ArbaaEnd table={table} />}
      </div>
    </>
  );
}
