import React, { memo, useMemo, type RefObject } from 'react';
import { cn } from '@/Lib/utils';
import type { Mode, Run } from '../../_lib/siniyeh/game';
import { LINES, SIDE, covered, fullLines, type Tray } from '../../_lib/siniyeh/tray';
import { leavingOf, type Effect } from '../../_lib/siniyeh/useSiniyeh';
import { cellText } from '../../_lib/siniyeh/words';
import { pictureFor } from './PieceView';
import type { Held } from './useAim';

interface TrayProps {
  run: Run | null;
  effect: Effect | null;
  held: Held | null;
  trayRef: RefObject<HTMLDivElement | null>;
  onPress: (event: React.MouseEvent<HTMLElement>) => void;
}

const areaOf = (cell: number): string => `${Math.floor(cell / SIDE) + 1} / ${(cell % SIDE) + 1}`;

const NUMBERS = Array.from({ length: SIDE }, (_, i) => i);

/** What lies on the tray, for whoever plays by ear: the rows and columns are those a picked piece names. */
const TrayTable = memo(function TrayTable({ tray, mode }: { tray: Tray; mode: Mode }): React.ReactElement {
  return (
    <div className="sr-only">
      <table dir="ltr">
        <caption dir="rtl">الصينية</caption>
        <thead>
          <tr>
            <td />
            {NUMBERS.map((col) => (
              <th key={col} scope="col" dir="rtl">{`عمود ${col + 1}`}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {NUMBERS.map((row) => (
            <tr key={row}>
              <th scope="row" dir="rtl">{`صف ${row + 1}`}</th>
              {NUMBERS.map((col) => (
                <td key={col}>{cellText(tray[row * SIDE + col], mode)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
});

/** The enamel tray: what lies on it, where the held piece would land, and what is just leaving. */
export function TrayBoard({ run, effect, held, trayRef, onPress }: TrayProps): React.ReactElement {
  const Picture = pictureFor(run?.mode ?? 'shop');
  const piece = held && run?.hand[held.slot];
  const aim = useMemo(() => {
    const cells = piece && held && held.at !== null ? covered(piece.shape, held.at) : null;
    if (!cells || !run) return null;
    const lines = fullLines(run.tray.map((kind, cell) => (cells.includes(cell) ? 0 : kind)));
    return { cells: new Set(cells), closing: new Set(lines.flatMap((line) => LINES[line])) };
  }, [piece, held, run]);
  const laid = new Set(effect?.dropped.cells);

  return (
    <>
      {run && <TrayTable tray={run.tray} mode={run.mode} />}
      <div ref={trayRef} className={cn('sz-sin__tray', held && 'sz-sin__tray--aimed')} dir="ltr" onClick={onPress} aria-hidden="true">
        {Array.from({ length: SIDE * SIDE }, (_, cell) => {
          const kind = run?.tray[cell] ?? null;
          return (
            <span
              key={cell}
              data-cell={cell}
              className={cn('sz-sin__cell', aim?.closing.has(cell) && 'sz-sin__cell--closing', aim?.cells.has(cell) && 'sz-sin__cell--aim')}
              style={{ gridArea: areaOf(cell), '--wave': Math.floor(cell / SIDE) + (cell % SIDE) } as React.CSSProperties}
            >
              {kind !== null && (
                <span key={laid.has(cell) ? effect?.key : 'still'} className={laid.has(cell) ? 'sz-sin__sweet sz-sin__sweet--laid' : 'sz-sin__sweet'}>
                  <Picture kind={kind} />
                </span>
              )}
              {aim?.cells.has(cell) && piece && (
                <span className="sz-sin__sweet sz-sin__sweet--shade">
                  <Picture kind={piece.kind} />
                </span>
              )}
            </span>
          );
        })}
        {effect && effect.dropped.lines.length > 0 && (
          <React.Fragment key={effect.key}>
            {leavingOf(effect.dropped).map(({ cell, kind, after }) => (
              <span key={cell} className="sz-sin__leaving" style={{ gridArea: areaOf(cell), '--after': after } as React.CSSProperties}>
                <Picture kind={kind} />
              </span>
            ))}
            {effect.dropped.lines.map((line) => (
              <span
                key={line}
                className={line < SIDE ? 'sz-sin__cut' : 'sz-sin__cut sz-sin__cut--down'}
                style={{ gridArea: line < SIDE ? `${line + 1} / 1 / ${line + 2} / -1` : `1 / ${line - SIDE + 1} / -1 / ${line - SIDE + 2}` }}
              />
            ))}
          </React.Fragment>
        )}
      </div>
    </>
  );
}
