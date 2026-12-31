import React, { useEffect, useState } from 'react';
import { ChevronsUp, Lightbulb, RotateCcw, Undo2 } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { DialogClose } from '@/Components/ui/dialog';
import { SUITS } from '@/Domain/games/cards';
import { confirmDialog } from '@/Lib/confirm';
import { clock } from '../_lib/clock';
import { daysText } from '../_lib/daily';
import { LEVELS } from '../_lib/levels';
import type { Deal } from '../_lib/solitaire';
import { playSound } from '../_lib/gameSounds';
import { useFocusRescue } from '../_lib/useFocusRescue';
import { useSolitaire, type DealKind } from '../_lib/useSolitaire';
import { ScorePortal } from './HeaderPortal';
import OrangeTree from './solitaire/OrangeTree';
import SolitaireBoard from './solitaire/SolitaireBoard';
import SolitaireEnd from './solitaire/SolitaireEnd';
import { SOLITAIRE_STEPS } from './solitaire/guide';
import GuideSteps from './start/GuideSteps';
import StartGuide from './start/StartGuide';
import BarScore from './table/BarScore';
import ModeSwitch from './table/ModeSwitch';
import TableMenu from './table/TableMenu';
import './table.css';
import './match/match.css';
import './solitaire/solitaire.css';

const KINDS: { value: DealKind; label: string }[] = [
  { value: 'any', label: 'أي دست' },
  { value: 'today', label: 'دست اليوم' },
];

/** What the server draws, and the page before its first deal. */
const BARE: Deal = { stock: [], waste: [], foundations: [[], [], [], []], tableau: [[], [], [], [], [], [], []] };

/** Until the last card of a deal has landed. */
const DEALING_MS = 1_500;

/** Klondike in the yard of a house in Damascus: every suit is a bitter orange tree, and every card home is an orange on it. */
export default function Solitaire(): React.ReactElement {
  const table = useSolitaire();
  const { begins, deal, match, kind, seconds, moves, best, won, settled, hint } = table;
  const board = deal ?? BARE;
  const root = useFocusRescue<HTMLDivElement>(['.sz-end__keys', '.sz-solo__pack']);
  useEffect(() => {
    if (match > 0) playSound('open');
  }, [match]);
  /** The last deal that is all on the table. */
  const [dealt, setDealt] = useState(0);
  useEffect(() => {
    const timer = window.setTimeout(() => setDealt(match), DEALING_MS);
    return () => window.clearTimeout(timer);
  }, [match]);

  const leave = async (title: string, confirmText: string, go: () => void): Promise<void> => {
    const sure = !table.canUndo || (await confirmDialog({ title, description: 'ستضيع النقلات الحالية.', confirmText, cancelText: 'متابعة اللعبة', destructive: true }));
    if (sure) go();
  };
  const said = hint === 'none' ? 'ما في نقلة واضحة' : kind === 'today' && ['دست اليوم', daysText(table.days)].filter(Boolean).join('، ');

  return (
    <>
      <div role="status" className="sr-only">
        {table.announcement}
      </div>
      <StartGuide start={begins} steps={SOLITAIRE_STEPS} levelled={kind === 'any'} />
      <TableMenu
        scores={[
          { label: 'الوقت', value: clock(seconds), ours: true },
          { label: 'الحركات', value: moves },
          ...(best ? [{ label: 'أفضل وقت', value: clock(best) }] : []),
        ]}
        newLabel={kind === 'today' ? 'دست تاني' : 'دست جديد'}
        onNew={() => (kind === 'today' ? table.start('any') : void leave('بدء دست جديد؟', 'دست جديد', table.fresh))}
      >
        <ModeSwitch label="الدست" options={KINDS} value={kind} onChange={table.start} />
        {kind === 'any' && <ModeSwitch label="الصعوبة" options={LEVELS} value={begins.level} onChange={begins.setLevel} />}
        <DialogClose asChild>
          <Button variant="outline" onClick={() => void leave('البدء من الأول؟', 'من الأول', table.again)} disabled={!table.canUndo && !won} className="h-12 rounded-full text-base font-bold">
            <RotateCcw className="size-5" />
            نفس الدست من الأول
          </Button>
        </DialogClose>
      </TableMenu>
      <ScorePortal>
        <div className="sz-bar">
          <BarScore label="الوقت" value={clock(seconds)} still lamp />
          <p className="sz-solo__kind">{said}</p>
          <BarScore label="الحركات" value={moves} still />
        </div>
      </ScorePortal>
      <div ref={root} dir="ltr" className="sz-solo">
        <div key={match} className={`sz-solo__yard ${deal && dealt !== match ? 'sz-solo__yard--dealing' : ''}`} inert={won}>
          <SolitaireBoard table={table} deal={board} />
          <div className="sz-solo__foot">
            <button type="button" onClick={table.undo} disabled={!table.canUndo} className="sz-key sz-solo__key sz-solo__key--undo" aria-label="تراجع">
              <Undo2 className="size-6" aria-hidden="true" />
            </button>
            {SUITS.map((suit, index) => (
              <OrangeTree key={suit} suit={suit} count={board.foundations[index].length} className={`sz-solo__tree sz-solo__tree--${index + 1}`} />
            ))}
            {settled ? (
              <button type="button" onClick={table.send} disabled={table.sending} className="sz-key sz-solo__key sz-solo__key--hint sz-solo__key--send" aria-label="طلّع الباقي">
                <ChevronsUp className="size-6" aria-hidden="true" />
              </button>
            ) : (
              <button type="button" onClick={table.showHint} disabled={won} className="sz-key sz-solo__key sz-solo__key--hint" aria-label="تلميح">
                <Lightbulb className="size-6" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
        {won && <SolitaireEnd table={table} />}
      </div>
    </>
  );
}

export function SolitaireRules(): React.ReactElement {
  return (
    <>
      <GuideSteps steps={SOLITAIRE_STEPS} />
      <ul className="list-disc space-y-1.5 ps-5">
        <li>الهدف: كل نوع لحاله من الآس (A) للملك (K). كل ورقة بتوصل بتطلع برتقالة على شجرتها.</li>
        <li>بالأعمدة الورق نازل: ورقة أصغر بواحد وبلون تاني، أحمر على أسود أو أسود على أحمر.</li>
        <li>العمود الفاضي بياخد ملك بس.</li>
        <li>المخزون بيعطي ورقة كل مرة، وبالصعب تلاتة وما بينلعب غير يلي فوق. وبس يخلص بينقلب من جديد.</li>
        <li>لمسة على ورقة بتوديها لمكانها، ولمسة تانية بتجرّب مكان غيره. والسحب بيحطها بالمكان المطلوب.</li>
        <li>كل دست هون إله حل، بكل المستويات. والسهل دسوت بتسامح عالغلط أكتر.</li>
        <li>دست اليوم واحد لكل الناس مهما كان المستوى، وبيتغير كل يوم.</li>
      </ul>
    </>
  );
}
