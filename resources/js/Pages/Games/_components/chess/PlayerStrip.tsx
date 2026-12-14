import React from 'react';
import { Infinity as Unlimited } from 'lucide-react';
import type { Move } from 'chess.js';
import { COLOUR_NAME, other, type Colour } from '../../_lib/chess';
import { capturedMaterial } from '../../_lib/chessMaterial';
import { SideMark } from './parts';
import ChessPiece from './ChessPiece';

interface Props {
  side: Colour;
  active: boolean;
  history: readonly Move[];
  name: React.ReactNode;
  elo?: number;
  estimate?: boolean;
  avatar?: React.ReactNode;
  detail?: React.ReactNode;
  clock?: React.ReactNode;
}

export default function PlayerStrip({ side, active, history, name, elo, estimate, avatar, detail, clock }: Props) {
  const { pieces, advantage } = capturedMaterial(history, side);
  return (
    <div className="chess-seat relative flex min-w-0 items-center gap-2" data-chess-side={side} data-active={active}>
      <div className="chess-avatar size-10 shrink-0 rounded-lg">
        {avatar ?? <SideMark side={side} className="size-full" />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-sm font-extrabold sm:text-base">
          <div className="min-w-0 truncate">{name}</div>
          {elo !== undefined && (
            <span dir="ltr" className="shrink-0 text-sm font-bold tabular-nums text-muted-foreground">
              Elo {estimate ? '≈' : ''}{elo}
            </span>
          )}
        </div>
        <div className="flex min-h-5 flex-wrap items-center gap-x-1.5 text-xs text-muted-foreground">
          <span>{COLOUR_NAME[side]}</span>
          {detail}
          {pieces.length > 0 && (
            <span className="flex items-center ps-1" aria-hidden>
              {pieces.map((piece, i) => (
                <span key={i} className="-ms-1.5 size-4">
                  <ChessPiece type={piece} colour={other(side)} />
                </span>
              ))}
            </span>
          )}
          {advantage > 0 && <span dir="ltr" className="font-bold text-foreground">+{advantage}</span>}
        </div>
      </div>
      {clock === undefined ? (
        <div className="chess-unlimited flex min-w-16 items-center justify-center rounded-md px-3 py-1.5">
          <Unlimited aria-label="بلا توقيت" className="size-6" />
        </div>
      ) : clock}
    </div>
  );
}
