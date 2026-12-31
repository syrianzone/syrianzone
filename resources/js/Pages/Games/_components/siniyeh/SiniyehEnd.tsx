import React, { useEffect, useRef } from 'react';
import { Undo2 } from 'lucide-react';
import { playSound } from '../../_lib/gameSounds';
import type { Run } from '../../_lib/siniyeh/game';
import type { SiniyehTable } from '../../_lib/siniyeh/useSiniyeh';
import { GameAppAtEnd } from '../match/GameApp';
import ShareResult from '../match/ShareResult';
import WinBurst from '../table/WinBurst';
import { Box, BoxMark } from './Box';
import { pictureFor } from './PieceView';

/** The tray as it was left, small. Plain styles, because the picture to send is drawn outside the page. */
function TrayPicture({ run, size }: { run: Run; size: number }): React.ReactElement {
  const Picture = pictureFor(run.mode);
  const cell = size / 8.8;
  return (
    <div dir="ltr" style={{ display: 'grid', gridTemplateColumns: `repeat(8, ${cell}px)`, gridAutoRows: cell, padding: size * 0.025, borderRadius: size * 0.08, border: `${size * 0.025}px solid #d99a3c`, backgroundColor: '#16305f' }}>
      {run.tray.map((kind, i) => (
        <div key={i} style={{ padding: cell * 0.04 }}>
          {kind !== null && <Picture kind={kind} />}
        </div>
      ))}
    </div>
  );
}

/** Nothing on the shelf fits any more, or the pieces of the day are all on the tray. */
export function SiniyehEnd({ table }: { table: SiniyehTable }): React.ReactElement | null {
  const { run, phase, best, newBest, canUndo, mode } = table;
  const done = phase === 'done';
  const glad = done || newBest;
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => go.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    playSound(glad ? 'win' : 'loss');
  }, [glad]);
  if (!run) return null;
  const today = mode === 'today';
  const sums = [
    { label: 'النقاط', value: run.score, main: true },
    ...(mode === 'shop' ? [{ label: 'زباين', value: run.served, main: false }] : []),
    { label: 'خطوط', value: run.boxes, main: false },
    ...(newBest ? [] : [{ label: today ? 'أحسن اليوم' : 'أعلى نقاط', value: best, main: false }]),
  ];

  return (
    <div className="sz-end__panel" dir="rtl">
      {glad && <WinBurst marks={[<Box key={0} />]} />}
      <div className="sz-tbl__result">
        <p className="sz-tbl__result-title sz-tbl__result-title--long">{done ? 'حطّيتوا القطع كلها!' : 'ما عاد في مطرح'}</p>
        {newBest && <p className="sz-end__streak">{today ? 'أحسن نتيجة اليوم!' : 'أعلى نقاط لهلأ!'}</p>}
        <div className="sz-sin__last" aria-hidden="true">
          <TrayPicture run={run} size={168} />
        </div>
        <dl className="sz-end__sums">
          {sums.map(({ label, value, main }) => (
            <div key={label} className={main ? 'sz-end__record' : undefined}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <div className="sz-end__keys">
          <button ref={go} type="button" onClick={() => table.fresh()} className="sz-tbl__go">
            {today ? 'من الأول' : 'صينية جديدة'}
          </button>
          {canUndo && (
            <button type="button" onClick={table.undo} className="sz-key" aria-label="تراجع">
              <Undo2 className="size-5" aria-hidden="true" />
            </button>
          )}
          <ShareResult
            result={{
              slug: 'siniyeh',
              won: glad,
              headline: mode === 'shop' ? 'الزباين راضيين!' : today ? 'صينية اليوم!' : 'كلاسيك!',
              sides: [{ name: 'النقاط', total: String(run.score), faces: [], mine: true }],
              streak: newBest && !today ? 'أعلى نقاط لهلأ!' : null,
              question: today ? 'نفس القطع لكل الناس، مين بيجيب أكتر؟' : 'مين بيجيب أكتر؟',
              query: today ? '?today' : undefined,
            }}
            mark={<BoxMark />}
            scene={(story) => <TrayPicture run={run} size={story ? 190 : 132} />}
          />
        </div>
        <GameAppAtEnd />
      </div>
    </div>
  );
}
