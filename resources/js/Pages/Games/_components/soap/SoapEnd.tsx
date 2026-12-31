import React, { useEffect, useRef } from 'react';
import { Undo2 } from 'lucide-react';
import { TRAYS, canMove } from '../../_lib/engine2048';
import { playSound } from '../../_lib/gameSounds';
import type { SoapTable } from '../../_lib/use2048';
import { GameAppAtEnd } from '../match/GameApp';
import ShareResult from '../match/ShareResult';
import WinBurst from '../table/WinBurst';
import Wreath, { Leaf } from './Laurel';
import SoapFace from './SoapFace';
import SoapPicture from './SoapPicture';

/** 2048 is made, or nothing in the tray can move: the highest bar, the score, and the way on. */
export default function SoapEnd({ table }: { table: SoapTable }): React.ReactElement {
  const { run, stage, highest, best, newBest, canUndo } = table;
  const made = stage === 'made';
  const glad = made || newBest;
  /** The bar that made 2048 can also be the one that fills the tray. */
  const goesOn = made && run !== null && canMove(run.tiles, TRAYS[run.level]);
  const score = run?.score ?? 0;
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => go.current?.focus({ preventScroll: true }), []);
  useEffect(() => {
    if (!glad) playSound('loss');
  }, [glad]);

  return (
    <div className="sz-end__panel" dir="rtl">
      {glad && <WinBurst marks={[<Leaf key={0} />]} />}
      <div className="sz-tbl__result">
        <p className="sz-tbl__result-title sz-tbl__result-title--long">
          {made ? 'عملت 2048!' : 'ما ضل ولا نقلة'}
        </p>
        {newBest && <p className="sz-end__streak">أعلى نقاط لهلأ!</p>}
        <div dir="ltr" className="sz-soap__prize" role="img" aria-label={`أعلى قطعة ${highest}`}>
          <SoapFace value={highest} />
        </div>
        <dl className="sz-end__sums">
          <div className="sz-end__record">
            <dt>النقاط</dt>
            <dd>{score}</dd>
          </div>
          {!newBest && (
            <div>
              <dt>أعلى نقاط</dt>
              <dd>{best}</dd>
            </div>
          )}
        </dl>
        <div className="sz-end__keys">
          <button ref={go} type="button" onClick={goesOn ? table.goOn : table.start} className="sz-tbl__go">
            {goesOn ? 'متابعة اللعب' : 'لعبة جديدة'}
          </button>
          {!goesOn && canUndo && (
            <button type="button" onClick={table.undo} className="sz-key" aria-label="تراجع">
              <Undo2 className="size-5" aria-hidden="true" />
            </button>
          )}
          <ShareResult
            result={{
              slug: '2048',
              won: glad,
              headline: `عملت ${highest}!`,
              sides: [{ name: 'النقاط', total: String(score), faces: [], mine: true }],
              streak: newBest ? 'أعلى نقاط لهلأ!' : null,
              question: 'مين بيوصل لأكتر؟',
            }}
            mark={<Wreath />}
            scene={(story) => <SoapPicture tiles={run?.tiles ?? []} level={run?.level} size={story ? 180 : 132} />}
          />
        </div>
        <GameAppAtEnd />
      </div>
    </div>
  );
}
