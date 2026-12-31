import React, { useCallback, useEffect, useState } from 'react';
import { confirmDialog } from '@/Lib/confirm';
import { CITIES } from '../_lib/microbus/cities';
import { NEW_HERE, readBest, readKept, recordRide, writeKept, type Kept } from '../_lib/microbus/kept';
import { skyOf } from '../_lib/microbus/light';
import { LIVES } from '../_lib/microbus/ride';
import type { Result } from '../_lib/microbus/scene';
import { useBusAudio } from '../_lib/microbus/useBusAudio';
import { useFocusRescue } from '../_lib/useFocusRescue';
import { BusBar } from './microbus/BusBar';
import { Cabin } from './microbus/Cabin';
import { Ending } from './microbus/Ending';
import { FirstRide } from './microbus/FirstRide';
import { HowTo } from './microbus/HowTo';
import { Opening } from './microbus/Opening';
import { Street } from './microbus/Street';
import TableMenu from './table/TableMenu';
import './table.css';
import './table/players.css';
import './match/match.css';
import './microbus/microbus.css';
import './microbus/shelf.css';
import './microbus/sheets.css';

type Screen = { name: 'street' } | { name: 'how' } | { name: 'ride'; number: number } | { name: 'end'; result: Result; record: boolean };

/** «ورا الشوفير»: the seat behind the driver of a microbus, who takes everybody's fare and gives the change. */
export default function Microbus(): React.ReactElement {
  const audio = useBusAudio();
  const [kept, setKept] = useState(NEW_HERE);
  const [best, setBest] = useState<number[]>([]);
  const [riders, setRiders] = useState(0);
  const [screen, setScreen] = useState<Screen>({ name: 'street' });
  const root = useFocusRescue<HTMLDivElement>(['.sz-bus__foot', '.sz-bus__tray']);
  useEffect(() => {
    setKept(readKept());
    setBest(readBest());
  }, []);

  const keep = useCallback((next: Kept): void => {
    writeKept(next);
    setKept(next);
  }, []);
  const onEnd = useCallback(
    (result: Result): void => {
      const record = recordRide(result.level, result.riders);
      if (record) audio.play('record');
      setBest(readBest());
      setScreen({ name: 'end', result, record });
    },
    [audio],
  );

  const ride = (): void => setScreen({ name: 'ride', number: Date.now() });
  const go = (): void => (kept.learned.how === 0 ? setScreen({ name: 'how' }) : ride());
  const learned = (): void => {
    keep({ ...kept, learned: { ...kept.learned, how: 1 } });
    ride();
  };
  const leave = async (): Promise<void> => {
    const sure =
      screen.name !== 'ride' ||
      riders === 0 ||
      (await confirmDialog({ title: 'بدء رحلة جديدة؟', description: 'ستضيع الرحلة الحالية.', confirmText: 'رحلة جديدة', cancelText: 'متابعة الرحلة', destructive: true }));
    if (sure) setScreen({ name: 'street' });
  };

  const most = best[screen.name === 'end' ? screen.result.level : kept.level] ?? 0;
  const shown = screen.name === 'end' ? screen.result.riders : 0;
  const city = screen.name === 'end' ? CITIES[screen.result.city] : CITIES.find(({ id }) => id === kept.city)!;
  return (
    <>
      <TableMenu
        scores={[
          { label: 'ركّاب', value: screen.name === 'ride' ? riders : shown, ours: true },
          { label: 'أحسن رقم', value: most },
        ]}
        newLabel="رحلة جديدة"
        onNew={() => void leave()}
      />
      {screen.name !== 'ride' && <BusBar riders={shown} lives={screen.name === 'end' ? 0 : LIVES} driver={screen.name === 'end' ? 'angry' : 'calm'} best={most} />}
      <div ref={root} className="sz-bus" style={{ background: skyOf(city) }}>
        {screen.name !== 'ride' && <Street city={city} horizon={screen.name === 'end' ? 0.36 : 0.5} />}
        {screen.name === 'street' && <Opening kept={kept} keep={keep} audio={audio} onGo={go} />}
        {screen.name === 'how' && <FirstRide onGo={learned} />}
        {screen.name === 'ride' && <Cabin key={screen.number} kept={kept} keep={keep} audio={audio} best={most} onRiders={setRiders} onEnd={onEnd} />}
        {screen.name === 'end' && <Ending {...screen} best={most} kept={kept} keep={keep} audio={audio} onAgain={ride} />}
      </div>
    </>
  );
}

export function MicrobusRules(): React.ReactElement {
  return (
    <>
      <HowTo />
      <ul className="list-disc space-y-1.5 ps-5">
        <li>الأجرة بتتغيّر من محافظة لمحافظة، وبتضل مكتوبة جنب الزمّور.</li>
        <li>الكومة الفاضية: لمسة عليها وبيفرّطلنا الباص كلّو.</li>
        <li>الباقي الناقص بيرجع عالدرج، والزايد من جيبتنا وبينحسب غلطة. أول محافظة عالرايق بلا وقت وبلا غلط.</li>
        <li>كل 10 مرات ورا بعض بلا غلط، وكل آخر خط، بيرجّعوا شجرة على مراية الشوفير.</li>
        <li>الدجاجة الهربانة بتبيض 3 ورقات من فئة 10 إذا انلقطت، وبتاكل وحدة إذا هربت.</li>
        <li>المطبّ بيوقّع كل شي بالإيد على الدرج.</li>
        <li>من لوحة المفاتيح: الأرقام من 1 لـ 6 للمصاري، وEsc لترجيعها، وH أو المسافة للزمّور.</li>
        <li>الأرقام والكتابات محفوظين على هالجهاز.</li>
      </ul>
    </>
  );
}
