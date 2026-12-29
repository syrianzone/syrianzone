import React from 'react';
import { cn } from '@/Lib/utils';
import { fitsSomewhere, type Run } from '../../_lib/siniyeh/game';
import { pieceText } from '../../_lib/siniyeh/words';
import { PieceView } from './PieceView';
import type { Held, useAim } from './useAim';

interface ShelfProps {
  run: Run | null;
  held: Held | null;
  press: ReturnType<typeof useAim>['press'];
}

/** The three pieces that wait. One that fits nowhere is grey. */
export function Shelf({ run, held, press }: ShelfProps): React.ReactElement {
  return (
    <div className="sz-sin__shelf" dir="ltr" data-focus-group="shelf">
      {(run?.hand ?? [null, null, null]).map((piece, slot) => {
        const mine = held?.slot === slot;
        const roomy = run !== null && piece !== null && fitsSomewhere(run.tray, piece);
        return (
          <span key={slot} className="sz-sin__slot">
            {run && piece && (
              <button
                key={`${run.dealt}`}
                type="button"
                aria-label={pieceText(piece.shape, piece.kind, run.mode, roomy)}
                aria-pressed={mine}
                className={cn('sz-sin__key', mine && (held.dragged ? 'sz-sin__key--away' : 'sz-sin__key--picked'), !roomy && 'sz-sin__key--dead')}
                style={{ '--nth': slot } as React.CSSProperties}
                {...press(slot)}
              >
                <PieceView piece={piece} mode={run.mode} />
              </button>
            )}
          </span>
        );
      })}
    </div>
  );
}
