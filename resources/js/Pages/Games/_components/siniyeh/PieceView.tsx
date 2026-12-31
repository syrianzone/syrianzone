import React from 'react';
import type { Mode } from '../../_lib/siniyeh/game';
import { SHAPES, type Piece } from '../../_lib/siniyeh/tray';
import { Block, Sweet } from './sweets';

/** What lies in a cell: a sweet, or a plain block in the classic game. */
export const pictureFor = (mode: Mode): typeof Sweet => (mode === 'classic' ? Block : Sweet);

/** A piece as it is held: every cell is `--p` wide. */
export function PieceView({ piece, mode }: { piece: Piece; mode: Mode }): React.ReactElement {
  const { cells, rows, cols } = SHAPES[piece.shape];
  const Picture = pictureFor(mode);
  return (
    <span className="sz-sin__piece" style={{ '--rows': rows, '--cols': cols } as React.CSSProperties} aria-hidden="true">
      {cells.map(([row, col]) => (
        <span key={`${row}${col}`} style={{ gridArea: `${row + 1} / ${col + 1}` }}>
          <Picture kind={piece.kind} />
        </span>
      ))}
    </span>
  );
}
