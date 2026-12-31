import React, { useCallback, useEffect, useState } from 'react';
import { confirmDialog } from '@/Lib/confirm';
import { cn } from '@/Lib/utils';
import { LIVES } from '../_lib/kahraba/house';
import { NEW_HERE, readBest, readKept, recordHouse, writeKept, type Kept } from '../_lib/kahraba/kept';
import type { Result } from '../_lib/kahraba/scene';
import { useHouseAudio } from '../_lib/kahraba/useHouseAudio';
import { useFocusRescue } from '../_lib/useFocusRescue';
import { Ending } from './kahraba/Ending';
import { FirstNight } from './kahraba/FirstNight';
import { Flat } from './kahraba/Flat';
import { HouseBar } from './kahraba/HouseBar';
import { HowTo } from './kahraba/HowTo';
import { Opening } from './kahraba/Opening';
import { Street } from './kahraba/Sky';
import TableMenu from './table/TableMenu';
import './table.css';
import './table/players.css';
import './match/match.css';
import './kahraba/kahraba.css';
import './kahraba/rooms.css';
import './kahraba/art.css';
import './kahraba/sheets.css';

type Screen = { name: 'street' } | { name: 'how' } | { name: 'night'; number: number } | { name: 'end'; result: Result; record: boolean };

/** «إجت الكهربا»: a flat where the power comes and goes, and all that has to be done while it is here. */
export default function Kahraba(): React.ReactElement {
  const audio = useHouseAudio();
  const [kept, setKept] = useState(NEW_HERE);
  const [best, setBest] = useState<number[]>([]);
  const [jobs, setJobs] = useState(0);
  const [lit, setLit] = useState(false);
  const [screen, setScreen] = useState<Screen>({ name: 'street' });
  const root = useFocusRescue<HTMLDivElement>(['.sz-kah__foot', '.sz-kah__card']);
  useEffect(() => {
    setKept(readKept());
    setBest(readBest());
  }, []);

  const keep = useCallback((next: Kept): void => {
    writeKept(next);
    setKept(next);
  }, []);
  const { level } = kept;
  /** Kept as it grows: a game that is left in the middle was played too. */
  const onJobs = useCallback(
    (done: number): void => {
      setJobs(done);
      if (done > 0) recordHouse(level, done);
    },
    [level],
  );
  const onEnd = useCallback(
    (result: Result): void => {
      const record = result.jobs > (best[result.level] ?? 0);
      if (record) audio.play('record');
      setBest(readBest());
      setScreen({ name: 'end', result, record });
    },
    [audio, best],
  );

  const play = (): void => {
    setLit(false);
    setScreen({ name: 'night', number: Date.now() });
  };
  const go = (): void => (kept.learned.how === 0 ? setScreen({ name: 'how' }) : play());
  const learned = (): void => {
    keep({ ...kept, learned: { ...kept.learned, how: 1 } });
    play();
  };
  const leave = async (): Promise<void> => {
    const sure =
      screen.name !== 'night' ||
      jobs === 0 ||
      (await confirmDialog({ title: 'بدء لعبة جديدة؟', description: 'ستضيع الليالي الحالية.', confirmText: 'لعبة جديدة', cancelText: 'متابعة اللعب', destructive: true }));
    if (!sure) return;
    setBest(readBest());
    setScreen({ name: 'street' });
  };

  const playing = screen.name === 'night';
  const shown = screen.name === 'end' ? screen.result.jobs : 0;
  const most = best[screen.name === 'end' ? screen.result.level : kept.level] ?? 0;
  return (
    <>
      <TableMenu
        scores={[
          { label: 'شغلات', value: playing ? jobs : shown, ours: true },
          { label: 'أحسن رقم', value: most },
        ]}
        newLabel="لعبة جديدة"
        onNew={() => void leave()}
      />
      {!playing && <HouseBar jobs={shown} lives={screen.name === 'end' ? 0 : LIVES} best={most} />}
      <div ref={root} className={cn('sz-kah', !playing && lit && 'sz-kah__night--street')}>
        {!playing && (
          <div className="sz-kah__out">
            <Street />
          </div>
        )}
        {screen.name === 'street' && <Opening kept={kept} keep={keep} audio={audio} onLit={setLit} onGo={go} />}
        {screen.name === 'how' && <FirstNight onGo={learned} />}
        {screen.name === 'night' && <Flat key={screen.number} kept={kept} keep={keep} audio={audio} best={most} onJobs={onJobs} onEnd={onEnd} />}
        {screen.name === 'end' && <Ending {...screen} best={most} kept={kept} keep={keep} audio={audio} onAgain={play} />}
      </div>
    </>
  );
}

export function KahrabaRules(): React.ReactElement {
  return (
    <>
      <HowTo />
      <ul className="list-disc space-y-1.5 ps-5">
        <li>كل شغلة مكتوب عليها كم أمبير بتاكل. فينا نوصّلها بالعتمة لتشتغل أول ما تجي.</li>
        <li>القاطع بينزّل معو آخر شغلة وصلناها، وبيضل حامي شوي قبل ما يرتفع.</li>
        <li>الدينمو بدّو مي وكهربا سوا، والإبريق بيبرد إذا قطعت.</li>
        <li>البطارية بتشغّل الموبايلات والتلفزيون بالعتمة لحتى تفضى.</li>
        <li>إذا قوي الضو كتير، تنزيل القاطع باليد بيحمي كل شي مرة وحدة.</li>
        <li>الجار اللي بياخد وصلة بيجيب أكلة من بلدو لسفرة الجيران، وبيرجّع شمعة طافية.</li>
        <li>أول ليلة عـ«تلاتة بتلاتة» بلا وقت وبلا خسارة.</li>
        <li>من لوحة المفاتيح: الأرقام لشغلات الشريط بالترتيب، والمسافة للقاطع، وB للبطارية، وC للجار.</li>
        <li>الأرقام محفوظة على هالجهاز.</li>
      </ul>
    </>
  );
}
