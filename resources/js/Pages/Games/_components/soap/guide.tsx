import React from 'react';
import { Tapped, type GuideStep } from '../start/GuideSteps';
import SoapFace from './SoapFace';
import { SoapStone } from './SoapTray';

const Bar = ({ value }: { value: number }): React.ReactElement => (
  <span className="sz-soap-how__bar">
    <SoapFace value={value} />
  </span>
);

const Sign = ({ children }: { children: string }): React.ReactElement => <b className="sz-soap-how__sign">{children}</b>;

/** A small tray, a word for each row: `.` is an empty place and `s` the stone. */
function Corner({ rows }: { rows: readonly string[] }): React.ReactElement {
  return (
    <span className="sz-soap-how__tray" style={{ '--side': rows.length } as React.CSSProperties}>
      {rows.flatMap((row, r) =>
        [...row].map((cell, c) => (
          <span key={`${r}${c}`} className="sz-soap-how__place">
            {cell === 's' ? <SoapStone /> : cell !== '.' && <SoapFace value={Number(cell)} />}
          </span>
        )),
      )}
    </span>
  );
}

export const SOAP_STEPS: readonly GuideStep[] = [
  {
    title: 'سحبة لأي جهة',
    words: 'كل القطع بتمشي سوا، وبتنزل قطعة جديدة',
    picture: (
      <span className="sz-soap-how__pushed">
        <Tapped>
          <Corner rows={['.2.', '4..', '2..']} />
        </Tapped>
      </span>
    ),
  },
  {
    title: 'متل بعض بيصيروا وحدة',
    words: 'بتدبل، ومجموعها بينزاد عالنقاط',
    picture: (
      <>
        <Bar value={8} />
        <Sign>+</Sign>
        <Bar value={8} />
        <Sign>=</Sign>
        <Bar value={16} />
      </>
    ),
  },
  { title: 'الهدف 2048', words: 'الكبيرة بالزاوية، والباقي حواليها بالترتيب', picture: <Bar value={2048} /> },
  {
    title: 'إذا انسدّت الصينية',
    words: 'وما ضل اتنين متل بعض جنب بعض، بتخلص اللعبة',
    picture: <Corner rows={['248', '824', '482']} />,
  },
  { title: 'بالصعب في حجرة', words: 'بالزاوية، ما بتتزحزح ولا بتندمج', picture: <Corner rows={['s2.', '4..', '...']} /> },
];
