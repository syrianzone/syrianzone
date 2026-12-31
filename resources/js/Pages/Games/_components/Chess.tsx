import React, { useState } from 'react';
import { FlipVertical2, Trophy, Undo2 } from 'lucide-react';
import { castName } from '../_lib/cast';
import { COLOUR_NAME, type Colour } from '../_lib/chess';
import { useChessAppearance } from '../_lib/chessAppearance';
import { outcomeFor, type DuelMode } from '../_lib/duelMatch';
import { LEVELS } from '../_lib/levels';
import { useChess, type ChessTable } from '../_lib/useChess';
import { useFocusRescue } from '../_lib/useFocusRescue';
import { useReview } from '../_lib/useReview';
import { useSoundOn } from '../_lib/useSoundOn';
import { ScorePortal } from './HeaderPortal';
import ChessEnd from './chess/ChessEnd';
import ChessPiece from './chess/ChessPiece';
import ChessStage from './chess/ChessStage';
import LookFields from './chess/LookFields';
import { CHESS_STEPS } from './chess/guide';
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

/** The keys beside the moves. */
function Keys({ table, onResult }: { table: ChessTable; onResult?: () => void }): React.ReactElement {
  return (
    <>
      {onResult ? (
        <button type="button" onClick={onResult} className="sz-duel__key">
          <Trophy className="size-5" aria-hidden="true" />
          النتيجة
        </button>
      ) : (
        <button type="button" onClick={table.takeBack} disabled={!table.canUndo} className="sz-duel__key" aria-label="تراجع عن آخر نقلة">
          <Undo2 className="size-5" aria-hidden="true" />
        </button>
      )}
      <button type="button" onClick={table.flip} className="sz-duel__key" aria-label="اقلب الرقعة">
        <FlipVertical2 className="size-5" aria-hidden="true" />
      </button>
    </>
  );
}

/** Chess on this device: an inlaid Damascene box between the reader and whoever sits across. */
export default function Chess(): React.ReactElement {
  const table = useChess();
  const { sitting, face, start, outcome, ended, line, record } = table;
  const { mode, human, tally } = sitting;
  const [{ pieces }] = useChessAppearance();
  const review = useReview(table.history.length);
  /** The game whose result the reader has put aside, to look back over its moves. */
  const [reviewing, setReviewing] = useState<number | null>(null);
  const looksBack = reviewing === table.match;
  const covered = ended && !looksBack;

  const friends = mode === 'friend';
  const result = friends || !outcome ? null : outcomeFor(outcome.winner, human);
  const mood: Mood = result === 'win' ? 'sad' : result === 'loss' ? 'happy' : 'calm';
  const nameOf = (side: Colour): string => (friends ? COLOUR_NAME[side] : side === human ? 'أنت' : castName(face));
  const names = friends ? [COLOUR_NAME.w, COLOUR_NAME.b] : ['أنت', 'الشباب'];
  const root = useFocusRescue<HTMLDivElement>(['.sz-end__keys', '.sz-chess-board [tabindex="0"]']);
  useSoundOn(result === 'loss', 'loss');
  useSoundOn(outcome !== null && outcome.winner === null, 'draw');

  return (
    <>
      <div role="status" className="sr-only">
        {table.announcement}
      </div>
      <StartGuide start={start} steps={CHESS_STEPS} levelled={!friends} />
      <TableMenu
        scores={[
          { label: names[0], value: tally[0], ours: true },
          { label: names[1], value: tally[1] },
        ]}
        stats={record.stats}
        onNew={() => void table.startOver()}
      >
        <ModeSwitch options={MODES} value={mode} onChange={(next) => void table.startOver(next)} />
        {!friends && <ModeSwitch label="مستوى الحاسوب" options={LEVELS} value={start.level} onChange={start.setLevel} />}
        <LookFields />
      </TableMenu>
      <ScorePortal>
        <div className="sz-bar">
          <BarScore label={names[0]} value={tally[0]} lamp />
          {friends ? <span /> : <RivalTrack sitting={sitting} mark={<ChessPiece set={pieces} type="k" colour={human} />} onChoose={table.choose} />}
          <BarScore label={names[1]} value={tally[1]} />
        </div>
      </ScorePortal>
      <div ref={root} className="sz-duel__table">
        <ChessStage
          key={table.match}
          orientation={table.orientation}
          history={table.history}
          review={review}
          movable={table.canMove ? table.turn : null}
          onMove={table.move}
          label={friends ? 'رقعة الشطرنج' : `رقعة الشطرنج: تلعب بـ${COLOUR_NAME[human]}`}
          inert={covered}
          plate={(side, place) => {
            const theirs = !friends && side !== human;
            return (
              <DuelPlate
                side={place}
                name={nameOf(side)}
                mark={<ChessPiece set={pieces} type="k" colour={side} />}
                face={theirs ? face : undefined}
                mood={mood}
                turn={!outcome && table.turn === side}
                says={theirs && !covered ? (line ?? undefined) : undefined}
              />
            );
          }}
          keys={<Keys table={table} onResult={ended && looksBack ? () => setReviewing(null) : undefined} />}
        />
        {ended && <ChessEnd table={table} hidden={looksBack} onReview={() => setReviewing(table.match)} />}
      </div>
    </>
  );
}
