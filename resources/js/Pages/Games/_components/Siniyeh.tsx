import React, { lazy, Suspense, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MessageSquareQuote, Undo2 } from 'lucide-react';
import { confirmDialog } from '@/Lib/confirm';
import { cn } from '@/Lib/utils';
import { LEVELS, type Level } from '../_lib/levels';
import { playSound } from '../_lib/gameSounds';
import type { Mode } from '../_lib/siniyeh/game';
import { useSiniyeh } from '../_lib/siniyeh/useSiniyeh';
import { MODES, type CustomerId } from '../_lib/siniyeh/words';
import { useFocusRescue } from '../_lib/useFocusRescue';
import HeaderButton from './HeaderButton';
import HeaderPortal, { ScorePortal } from './HeaderPortal';
import { Box } from './siniyeh/Box';
import { Counter } from './siniyeh/Counter';
import { Flash } from './siniyeh/Flash';
import { Flight } from './siniyeh/Flight';
import { PieceView } from './siniyeh/PieceView';
import { Rolling } from './siniyeh/Rolling';
import { Shelf } from './siniyeh/Shelf';
import { SiniyehEnd } from './siniyeh/SiniyehEnd';
import { Street } from './siniyeh/Street';
import { TrayBoard } from './siniyeh/Tray';
import { stepsFor } from './siniyeh/guide';
import { useAim } from './siniyeh/useAim';
import GuideSteps from './start/GuideSteps';
import StartGuide from './start/StartGuide';
import BarScore from './table/BarScore';
import ModeSwitch from './table/ModeSwitch';
import TableMenu from './table/TableMenu';
import './table.css';
import './table/players.css';
import './match/match.css';
import './siniyeh/siniyeh.css';
import './siniyeh/shop.css';

// The map of Syria comes with it.
const Dictionary = lazy(() => import('./siniyeh/Dictionary'));

/** «صينية الحلو»: a block puzzle on the tray of a sweets shop, with customers, without them, or the tray of the day. */
export default function Siniyeh(): React.ReactElement {
  const table = useSiniyeh();
  const { run, mode, effect, ended, best, start, seats } = table;
  const root = useFocusRescue<HTMLDivElement>(['.sz-end__keys', '.sz-sin__shelf']);
  const tray = useRef<HTMLDivElement>(null);
  const aim = useAim(table, tray);
  const { held } = aim;
  const piece = held?.dragged ? run?.hand[held.slot] : null;
  const score = run?.score ?? 0;
  const cheer = effect?.cheer;
  const [asked, setAsked] = useState<{ open: boolean; who: CustomerId | null; from: HTMLElement } | null>(null);
  const ask = (who: CustomerId | null, from: HTMLElement): void => {
    playSound('page');
    setAsked({ open: true, who, from });
  };

  /** A tray on which something lies is not lost without a yes. */
  const mayDrop = async (): Promise<boolean> =>
    score === 0 ||
    table.phase !== 'playing' ||
    confirmDialog({ title: 'بدء صينية جديدة؟', description: 'ستضيع الصينية الحالية.', confirmText: 'صينية جديدة', cancelText: 'متابعة اللعب', destructive: true });
  const fresh = async (level?: Level): Promise<void> => {
    if (await mayDrop()) table.fresh(level);
  };

  return (
    <>
      <div role="status" className="sr-only">
        {aim.said || table.announcement}
      </div>
      <StartGuide start={start} steps={stepsFor(mode)} levelled={mode !== 'today'}>
        <ModeSwitch<Mode> options={MODES} value={mode} onChange={table.setMode} />
      </StartGuide>
      <TableMenu
        scores={[
          { label: 'النقاط', value: score, ours: true },
          ...(mode === 'shop' ? [{ label: 'زباين', value: run?.served ?? 0 }] : []),
          { label: mode === 'today' ? 'أحسن اليوم' : 'أعلى نقاط', value: best },
        ]}
        newLabel={mode === 'today' ? 'من الأول' : 'صينية جديدة'}
        onNew={() => void fresh()}
      >
        <ModeSwitch<Mode> options={MODES} value={mode} onChange={table.setMode} />
        {mode !== 'today' && <ModeSwitch<Level> label="الصعوبة" options={LEVELS} value={run?.level ?? start.level} onChange={(level) => void fresh(level)} />}
      </TableMenu>
      {mode === 'shop' && (
        <HeaderPortal>
          <HeaderButton icon={MessageSquareQuote} aria-haspopup="dialog" onClick={(event) => ask(null, event.currentTarget)}>
            القاموس
          </HeaderButton>
        </HeaderPortal>
      )}
      {asked && (
        <Suspense fallback={null}>
          <Dictionary {...asked} onClose={() => setAsked({ ...asked, open: false })} />
        </Suspense>
      )}
      <ScorePortal>
        <div className="sz-bar">
          <BarScore label="النقاط" value={<Rolling value={score} />} still lamp />
          <p className="sz-sin__tally">
            {mode === 'shop' && (
              <span key={run?.served} title="زباين">
                <Box />
                <b dir="ltr">{run?.served ?? 0}</b>
                <span className="sr-only">زباين</span>
              </span>
            )}
            {mode === 'today' && (
              <span>
                <b dir="ltr">{Math.min(run?.dealt ?? 1, 10)}/10</b>
              </span>
            )}
          </p>
          <BarScore label={mode === 'today' ? 'أحسن اليوم' : 'أعلى نقاط'} value={best} still />
        </div>
      </ScorePortal>

      <div
        ref={root}
        className={cn('sz-sin', `sz-sin--${mode}`, table.phase === 'stuck' && 'sz-sin--stuck', (run?.streak ?? 0) > 1 && 'sz-sin--hot', start.held ? 'sz-sin--closed' : table.opened && 'sz-sin--open')}
        style={{ '--heat': Math.min(Math.max((run?.streak ?? 0) - 1, 0), 5) / 5 } as React.CSSProperties}
      >
        <span className="sz-sin__light" aria-hidden="true" />
        <div key={table.match} className="sz-sin__shop" inert={ended}>
          {mode === 'shop' && (
            <div className="sz-sin__window">
              <Street />
              <Counter seats={seats} kinds={run?.kinds ?? []} onAsk={ask} />
              <span className="sz-sin__awning" aria-hidden="true" />
            </div>
          )}
          <div className="sz-sin__table">
            <span className="sz-sin__fire" aria-hidden="true" />
            <TrayBoard run={run} effect={effect} held={held} trayRef={tray} onPress={aim.onTray} />
            {effect && (cheer || effect.dropped.lines.length > 0) && (
              <p key={effect.key} className="sz-sin__cheer" aria-hidden="true">
                {cheer && <span>{cheer}</span>}
                <b dir="ltr">
                  +{effect.dropped.gained}
                  {effect.streak > 1 && <i>×{effect.streak}</i>}
                </b>
              </p>
            )}
          </div>
          <Shelf run={run} held={held} press={aim.press} />
          <button type="button" onClick={table.undo} disabled={!table.canUndo} className="sz-key sz-sin__undo" aria-label="تراجع">
            <Undo2 className="size-6" aria-hidden="true" />
          </button>
        </div>
        <Flash effect={effect} root={root} />
        <Flight effect={effect} root={root} />
        <div key={`shutter${table.match}`} className={cn('sz-sin__shutter', !start.held && 'sz-sin__shutter--up')} aria-hidden="true">
          <span>صينية الحلو</span>
        </div>
        {ended && <SiniyehEnd table={table} />}
      </div>
      {piece &&
        run &&
        createPortal(
          <span ref={aim.ghost} className="sz-sin__ghost" style={{ '--p': `${aim.pitch}px` } as React.CSSProperties} dir="ltr">
            <PieceView piece={piece} mode={run.mode} />
          </span>,
          document.body,
        )}
    </>
  );
}

export function SiniyehRules(): React.ReactElement {
  return (
    <>
      <GuideSteps steps={stepsFor('shop')} />
      <ul className="list-disc space-y-1.5 ps-5">
        <li>القطعة بتنسحب بالإصبع أو بالفأرة، أو لمسة عليها ولمسة عالصينية. وبلوحة المفاتيح: Enter، والأسهم، وEnter.</li>
        <li>كل خانة بنقطة، والخط بـ 10، وخطين سوا بـ 30، وتلاتة بـ 60.</li>
        <li>الكومبو: كل خط جديد بيضرب النقاط بواحد زيادة، لحد 10. وبيضيع إذا مرّوا 3 قطع بلا خط.</li>
        <li>المحل: بالطلب خط فيه كذا حبّة من نوع واحد، أو كذا نوع، أو خطين سوا. نقاط الطلب دوبل، وما حدا مستعجل.</li>
        <li>القاموس: من وين كل كلمة بسوريا، وشو معناها. ولمسة عالزبون بتفتح كلماتو.</li>
        <li>كلاسيك: نفس اللعبة بلا زباين.</li>
        <li>صينية اليوم: 30 قطعة، نفسها لكل الناس، وبتتغير كل يوم. وفي طريقة لتنحطّ كلها.</li>
        <li>كل تلات قطع بيجوا، في ترتيب بيفوتوا فيه كلهن. وكل ما كانت اللعبة أصعب، القطع أكبر وأعوج.</li>
        <li>الصينية وأعلى نقاط محفوظين على هالجهاز.</li>
      </ul>
    </>
  );
}
