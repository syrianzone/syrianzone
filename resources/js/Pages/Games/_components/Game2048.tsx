import React from 'react';
import { Undo2 } from 'lucide-react';
import { confirmDialog } from '@/Lib/confirm';
import { LEVELS } from '../_lib/levels';
import { useFocusRescue } from '../_lib/useFocusRescue';
import { use2048 } from '../_lib/use2048';
import { useSwipes } from '../_lib/useSwipes';
import { ScorePortal } from './HeaderPortal';
import { Arch, Lamp } from './soap/Khan';
import SoapEnd from './soap/SoapEnd';
import SoapShelf from './soap/SoapShelf';
import SoapTray from './soap/SoapTray';
import { SOAP_STEPS } from './soap/guide';
import GuideSteps from './start/GuideSteps';
import StartGuide from './start/StartGuide';
import BarScore from './table/BarScore';
import ModeSwitch from './table/ModeSwitch';
import TableMenu from './table/TableMenu';
import './table.css';
import './match/match.css';
import './soap/soap.css';

/** 2048 in a soap khan of Aleppo: two bars of a kind are pressed into one, and every bar is older than the last. */
export default function Game2048(): React.ReactElement {
  const table = use2048();
  const { begins, run, stage, ended, best, gain } = table;
  const root = useFocusRescue<HTMLDivElement>(['.sz-end__keys', '.sz-soap__yard']);
  const swipes = useSwipes(table.request);
  const score = run?.score ?? 0;

  const leave = async (): Promise<void> => {
    const sure =
      stage === 'stuck' ||
      score === 0 ||
      (await confirmDialog({ title: 'بدء لعبة جديدة؟', description: 'ستضيع اللعبة الحالية.', confirmText: 'لعبة جديدة', cancelText: 'متابعة اللعبة', destructive: true }));
    if (sure) table.start();
  };

  return (
    <>
      <div role="status" className="sr-only">
        {table.announcement}
      </div>
      <StartGuide start={begins} steps={SOAP_STEPS} />
      <TableMenu
        scores={[
          { label: 'النقاط', value: score, ours: true },
          { label: 'أعلى نقاط', value: best },
        ]}
        newLabel="لعبة جديدة"
        onNew={() => void leave()}
      >
        <ModeSwitch label="الصعوبة" options={LEVELS} value={begins.level} onChange={begins.setLevel} />
      </TableMenu>
      <ScorePortal>
        <div className="sz-bar">
          <BarScore label="النقاط" value={score} still lamp />
          <p className="sz-soap__gain" aria-hidden="true">
            {gain && (
              <span key={gain.key} dir="ltr">
                +{gain.value}
              </span>
            )}
          </p>
          <BarScore label="أعلى نقاط" value={best} still />
        </div>
      </ScorePortal>
      <div ref={root} dir="ltr" className="sz-soap">
        <div key={table.match} className="sz-soap__yard" inert={ended} {...swipes}>
          <Arch className="sz-soap__arch--middle" />
          <Arch className="sz-soap__arch--shelf" />
          <Arch className="sz-soap__arch--lamp" />
          <Lamp push={table.push} />
          <SoapTray table={table} />
          <SoapShelf highest={table.highest} />
          <button type="button" onClick={table.undo} disabled={!table.canUndo} className="sz-key sz-soap__undo" aria-label="تراجع">
            <Undo2 className="size-6" aria-hidden="true" />
          </button>
        </div>
        {ended && <SoapEnd table={table} />}
      </div>
    </>
  );
}

export function Game2048Rules(): React.ReactElement {
  return (
    <>
      <GuideSteps steps={SOAP_STEPS} />
      <ul className="list-disc space-y-1.5 ps-5">
        <li>سحبة بالإصبع أو بالفأرة بتزيح كل القطع سوا، والأسهم ومفاتيح WASD كمان.</li>
        <li>قطعتين بنفس الرقم بيصيروا قطعة وحدة بمجموعهم، والمجموع بينزاد على النقاط.</li>
        <li>بعد كل نقلة بتنصب قطعة جديدة: 2، وأحياناً 4.</li>
        <li>الهدف قطعة 2048، وفيك تكمّل بعدها.</li>
        <li>بتخلص اللعبة بس تتعبّى الصينية وما يضل قطعتين متل بعض جنب بعض. التراجع بيرجّع آخر نقلة.</li>
        <li>متل صابون الغار: الرقم الصغير طازة وأخضر، والكبير معتّق ودهبي.</li>
        <li>السهل صينية 5 بـ5، والمتوسط 4 بـ4، والصعب 4 بـ4 وبزاويتها حجرة ما بتتزحزح.</li>
        <li>لكل مستوى لعبتو وأعلى نقاطو، محفوظين على هالجهاز.</li>
      </ul>
    </>
  );
}
