import React from 'react';
import { COLOUR_NAME, type EndReason } from '../../_lib/chess';
import { toThe } from '../../_lib/cast';
import { duelResult, outcomeFor } from '../../_lib/duelMatch';
import type { ChessTable } from '../../_lib/useChess';
import MatchEnd from '../match/MatchEnd';
import WinBurst from '../table/WinBurst';
import ChessPiece, { KnightMark } from './ChessPiece';
import MiniBoard from './MiniBoard';

const REASON: Record<EndReason, string> = {
  checkmate: 'كش مات',
  stalemate: 'جمود: لا نقلة ممكنة',
  insufficient: 'القطع الباقية لا تكفي',
  threefold: 'تكرّر الوضع ثلاث مرات',
  fifty: 'خمسون نقلة بلا أكل',
};

interface ChessEndProps {
  table: ChessTable;
  /** The reader is looking back over the moves. */
  hidden: boolean;
  onReview: () => void;
}

/** The end of a game: how it ended, the board as it was left, and the way back over its moves. */
export default function ChessEnd({ table, hidden, onReview }: ChessEndProps): React.ReactElement | null {
  const { sitting, face, lastWord, record, startOver } = table;
  if (!table.outcome) return null;
  const { winner, reason } = table.outcome;
  const friends = sitting.mode === 'friend';
  const outcome = outcomeFor(winner, sitting.human);
  const { title, result } = duelResult('chess', sitting, outcome);
  const board = (
    <button type="button" onClick={onReview} className="sz-chess-review">
      <MiniBoard fen={table.fen} orientation={table.orientation} />
      <span>{REASON[reason]}</span>
      <span className="sz-chess-review__go">مراجعة النقلات</span>
    </button>
  );
  return (
    <div className="sz-end__panel" hidden={hidden}>
      {(friends ? winner !== null : outcome === 'win') && (
        <WinBurst marks={(['q', 'n', 'p'] as const).map((type) => <ChessPiece key={type} set="pearl" type={type} colour={winner ?? 'w'} />)} />
      )}
      {friends ? (
        <div className="sz-tbl__result">
          <p className="sz-tbl__result-title">{winner ? `الفوز ${toThe(COLOUR_NAME[winner])}!` : 'تعادل!'}</p>
          <div className="sz-end__score">{board}</div>
          <div className="sz-end__keys">
            <button type="button" onClick={() => void startOver()} className="sz-tbl__go">
              لعبة جديدة
            </button>
          </div>
        </div>
      ) : (
        <MatchEnd
          title={title}
          record={record}
          line={lastWord && { ...lastWord, seat: face }}
          result={result}
          mark={<KnightMark />}
          onAgain={() => void startOver()}
        >
          {board}
        </MatchEnd>
      )}
    </div>
  );
}
