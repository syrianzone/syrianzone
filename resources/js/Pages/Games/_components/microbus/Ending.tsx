import React from 'react';
import { formatArabicCount } from '@/Lib/arabicCount';
import type { BusAudio } from '../../_lib/microbus/busAudio';
import type { Kept } from '../../_lib/microbus/kept';
import { LEVELS } from '../../_lib/microbus/levels';
import type { Result } from '../../_lib/microbus/scene';
import { WRITINGS } from '../../_lib/microbus/writings';
import { GameAppAtEnd } from '../match/GameApp';
import ShareResult from '../match/ShareResult';
import { Album } from './Album';
import { Car, Rear } from './Car';
import { Levels } from './Levels';
import { SteeringWheel } from './Things';

const GONE = { lines: ['نزلة هون!'], wide: 387 };
const LAUGHING = [1, 5, 2];

const carried = (riders: number): string => (riders === 0 ? 'نزّلني الشوفير!' : `وصّلت ${formatArabicCount(riders, { one: 'راكب', two: 'راكبين', few: 'ركّاب', many: 'راكب' })}!`);

interface EndingProps {
  result: Result;
  /** It is the best ride of its level. */
  record: boolean;
  /** The most passengers of its level. */
  best: number;
  kept: Kept;
  keep: (kept: Kept) => void;
  audio: BusAudio;
  onAgain: () => void;
}

/** The bus leaves without us. */
export function Ending({ result, record, best, kept, keep, audio, onAgain }: EndingProps): React.ReactElement {
  const { riders, bestStreak, lines, pocket, caught } = result;
  const level = LEVELS[result.level].name;
  const facts = [
    { label: 'ورا بعض بلا غلط', value: bestStreak },
    { label: 'المحافظات', value: lines },
    { label: 'من الجيبة', value: pocket },
  ];
  return (
    <div className="sz-bus__sheet sz-bus__sheet--end">
      <div className="sz-bus__away">
        <Rear who={LAUGHING} words={GONE} />
      </div>
      <div className="sz-bus__paper">
        <p className="sz-bus__huge">
          <b>{riders}</b> {riders >= 3 && riders <= 10 ? 'ركّاب' : 'راكب'}
        </p>
        <p className={record ? 'sz-bus__record' : undefined}>{record ? `رقم جديد ${level}!` : `أحسن رقم ${level}: ${best}`}</p>
        <dl className="sz-bus__facts">
          {facts.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {caught.length > 0 && (
          <ul className="sz-bus__caught">
            {caught.slice(-4).map((i) => (
              <li key={i} role="img" aria-label={WRITINGS[i].name}>
                <Car kind={WRITINGS[i].kind} words={WRITINGS[i]} />
              </li>
            ))}
          </ul>
        )}
        <Levels
          level={kept.level}
          onLevel={(next) => {
            audio.play('pick');
            keep({ ...kept, level: next });
          }}
        />
        <div className="sz-bus__foot">
          <button type="button" onClick={onAgain} className="sz-bus__go">
            كمان مرة
          </button>
          <ShareResult
            result={{
              slug: 'microbus',
              won: record,
              headline: carried(riders),
              sides: [{ name: 'ورا بعض بلا غلط', total: String(bestStreak), faces: [], mine: true }],
              streak: record ? `رقم جديد ${level}!` : null,
              question: 'مين بيوصّل أكتر؟',
            }}
            mark={<SteeringWheel />}
            scene={(story) => (
              <div style={{ width: story ? 230 : 165, height: story ? 216 : 155 }}>
                <Rear who={LAUGHING} words={GONE} />
              </div>
            )}
          />
          <Album caught={kept.writings} audio={audio} />
        </div>
      </div>
      <GameAppAtEnd />
    </div>
  );
}
