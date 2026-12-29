import React from 'react';
import type { PieceSymbol } from 'chess.js';
import { cn } from '@/Lib/utils';
import { useChessAppearance } from '../../_lib/chessAppearance';
import { Tapped, type GuideStep } from '../start/GuideSteps';
import ChessPiece from './ChessPiece';

/**
 * A corner of the board, a word for each row: a letter is a piece, white when it
 * is large, `*` a square to go to, and `x` a black pawn that can be taken. `lit`
 * is the square that was touched, `mated` the king with nowhere to go.
 */
function Corner({ rows, lit, mated, small }: { rows: readonly string[]; lit?: number; mated?: number; small?: boolean }): React.ReactElement {
  const [look] = useChessAppearance();
  const wide = rows[0].length;
  return (
    <span
      className={cn('sz-chess-how', small && 'sz-chess-how--small')}
      data-chess-board={look.board}
      style={{ '--n': wide, '--rows': rows.length } as React.CSSProperties}
    >
      {[...rows.join('')].map((cell, i) => {
        const type = cell === 'x' ? 'p' : /[a-z]/i.test(cell) ? (cell.toLowerCase() as PieceSymbol) : null;
        return (
          <span
            key={i}
            className={cn(
              (Math.floor(i / wide) + (i % wide)) % 2 ? 'sz-chess-sq--dark' : 'sz-chess-sq--light',
              i === lit && 'sz-chess-sq--selected',
              i === mated && 'sz-chess-sq--check',
              cell === 'x' && 'sz-chess-how__taken',
            )}
          >
            {type && <ChessPiece set={look.pieces} type={type} colour={/[A-Z]/.test(cell) ? 'w' : 'b'} />}
            {cell === '*' && <i className="sz-chess-dot" />}
          </span>
        );
      })}
    </span>
  );
}

export const CHESS_STEPS: readonly GuideStep[] = [
  {
    title: 'لمستين',
    words: 'وحدة عالقطعة، ووحدة على نقطة من يلي بيطلعوا',
    picture: (
      <Tapped>
        <Corner rows={['.....', '*...*', '.*.*.', '..B..']} lit={17} />
      </Tapped>
    ),
  },
  {
    title: 'القلعة دغري، والفيل بالورب',
    words: 'والوزير بيمشي متل التنين. والملك خانة وحدة لوين ما بدو',
    picture: (
      <>
        <Corner small rows={['*..', '*..', 'R**']} />
        <Corner small rows={['*.*', '.B.', '*.*']} />
      </>
    ),
  },
  {
    title: 'الحصان حرف L',
    words: 'وهو الوحيد يلي بينطّ من فوق غيرو',
    picture: <Corner rows={['.*.*.', '*PPP*', '.PNP.', '*...*']} lit={12} />,
  },
  {
    title: 'البيدق لقدّام',
    words: 'خانة خانة، وأول مرة فيه خانتين. وبياكل بالورب',
    picture: <Corner rows={['.....', '..*..', '.x*..', '..P..']} lit={17} />,
  },
  {
    title: 'كش مات',
    words: 'الملك مهدّد وما عندو مهرب: هيك بتخلص اللعبة',
    picture: <Corner rows={['..k..', '..Q..', '..K..']} mated={2} />,
  },
];
