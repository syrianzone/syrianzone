import React from 'react';
import { BOARDS, PIECES, useChessAppearance } from '../../_lib/chessAppearance';
import ChessPiece from './ChessPiece';

const OPTION =
  'grid min-w-0 place-items-center rounded-xl border-2 border-transparent p-1 hover:bg-muted aria-pressed:border-primary aria-pressed:bg-primary/10 focus-visible:outline-2 focus-visible:outline-ring';

const LEGEND = 'mb-1 text-sm font-bold';

/** What is picked, beside what it is picked for. */
const nameIn = (options: readonly (readonly [string, string])[], id: string): string => options.find(([value]) => value === id)?.[1] ?? '';

/** The board and the pieces, as this device draws them. */
export default function LookFields(): React.ReactElement {
  const [look, setLook] = useChessAppearance();
  return (
    <>
      <fieldset>
        <legend className={LEGEND}>{`الرقعة: ${nameIn(BOARDS, look.board)}`}</legend>
        <div className="grid grid-cols-6 gap-1">
          {BOARDS.map(([id, name]) => (
            <button key={id} type="button" className={OPTION} aria-label={name} aria-pressed={look.board === id} onClick={() => setLook({ ...look, board: id })}>
              <span data-chess-board={id} aria-hidden="true" dir="ltr" className="grid aspect-square w-full max-w-12 grid-cols-2 overflow-hidden rounded-md">
                <span className="sz-chess-sq--light" />
                <span className="sz-chess-sq--dark" />
                <span className="sz-chess-sq--dark" />
                <span className="sz-chess-sq--light" />
              </span>
            </button>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className={LEGEND}>{`القطع: ${nameIn(PIECES, look.pieces)}`}</legend>
        <div className="grid grid-cols-5 gap-1">
          {PIECES.map(([id, name]) => (
            <button key={id} type="button" className={OPTION} aria-label={name} aria-pressed={look.pieces === id} onClick={() => setLook({ ...look, pieces: id })}>
              <span aria-hidden="true" data-chess-board={look.board} dir="ltr" className="grid w-full max-w-20 grid-cols-2 overflow-hidden rounded-md">
                {(['b', 'w'] as const).map((colour) => (
                  <span key={colour} className={`aspect-square ${colour === 'b' ? 'sz-chess-sq--light' : 'sz-chess-sq--dark'}`}>
                    <ChessPiece type="n" colour={colour} set={id} />
                  </span>
                ))}
              </span>
            </button>
          ))}
        </div>
      </fieldset>
    </>
  );
}
