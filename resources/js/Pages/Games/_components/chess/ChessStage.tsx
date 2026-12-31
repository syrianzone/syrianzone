import React, { useEffect, useState } from 'react';
import type { Move } from 'chess.js';
import { INITIAL_FEN, other, type Colour } from '../../_lib/chess';
import { playSound } from '../../_lib/gameSounds';
import type { Review } from '../../_lib/useReview';
import ChessBoard from './ChessBoard';
import MosaicFrame from './MosaicFrame';
import MoveStrip from './MoveStrip';
import Taken from './Taken';
import '../duel/duel.css';
import './table.css';

interface ChessStageProps {
  /** The side at the reader's end. */
  orientation: Colour;
  /** The game as it stands, and the part of it shown. */
  history: readonly Move[];
  review: Review;
  /** The side that may move now, or null. */
  movable: Colour | null;
  onMove: (uci: string) => void;
  label: string;
  plate: (side: Colour, place: 'near' | 'far') => React.ReactNode;
  keys: React.ReactNode;
  /** The result covers it. */
  inert: boolean;
  /** Over the board: whoever is still to come. */
  children?: React.ReactNode;
}

/** The chess table, on this device and online: a player on either side of an inlaid box, what each has taken, and the moves. */
export default function ChessStage({ orientation, history, review, movable, onMove, label, plate, keys, inert, children }: ChessStageProps): React.ReactElement {
  const { ply, goTo } = review;
  const far = other(orientation);
  const shown = history.slice(0, ply);
  const last = shown.at(-1);
  useEffect(() => playSound('open'), []);

  // Only a step forward moves a piece; going back, the board is simply as it was.
  const [seen, setSeen] = useState({ ply, forward: false });
  if (seen.ply !== ply) setSeen({ ply, forward: ply === seen.ply + 1 });

  return (
    <div className="sz-duel__stage sz-chess-table" inert={inert}>
      {plate(far, 'far')}
      <Taken side={far} place="far" history={shown} />
      <div className="sz-duel__board">
        <div className="sz-chess-frame">
          <MosaicFrame orientation={orientation} />
          <ChessBoard
            fen={last?.after ?? INITIAL_FEN}
            orientation={orientation}
            movable={ply === history.length ? movable : null}
            onMove={onMove}
            lastMove={last ?? null}
            animateLastMove={seen.forward}
            label={ply === history.length ? label : `مراجعة المباراة: النقلة ${ply} من ${history.length}`}
          />
          {children}
        </div>
      </div>
      {plate(orientation, 'near')}
      <Taken side={orientation} place="near" history={shown} />
      <div className="sz-chess-foot">
        <MoveStrip history={history} ply={ply} goTo={goTo} />
        <div className="sz-duel__keys">{keys}</div>
      </div>
    </div>
  );
}
