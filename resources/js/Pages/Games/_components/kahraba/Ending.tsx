import React from 'react';
import { formatArabicCount } from '@/Lib/arabicCount';
import type { Loss } from '../../_lib/kahraba/house';
import type { HouseAudio } from '../../_lib/kahraba/houseAudio';
import type { Kept } from '../../_lib/kahraba/kept';
import { LEVELS } from '../../_lib/kahraba/levels';
import { NEIGHBOURS } from '../../_lib/kahraba/neighbours';
import type { Result } from '../../_lib/kahraba/scene';
import { GameAppAtEnd } from '../match/GameApp';
import ShareResult from '../match/ShareResult';
import { Bolt } from './Amps';
import { Dish } from './Dish';
import { Facade } from './Facade';
import { Levels } from './Levels';

const JOBS = { one: 'شغلة', two: 'شغلتين', few: 'شغلات', many: 'شغلة' };
const WHY: Record<Loss, string> = { night: 'راح الليل قبل ما نخلّص!', surge: 'احترقت الأجهزة من الكهربا العالية!', shirt: 'احترق القميص!', lift: 'ضلّت علقانة بالأسانسير!' };

interface EndingProps {
  result: Result;
  /** It is the best game of its level. */
  record: boolean;
  /** The most of its level. */
  best: number;
  kept: Kept;
  keep: (kept: Kept) => void;
  audio: HouseAudio;
  onAgain: () => void;
}

/** The last candle is out. */
export function Ending({ result, record, best, kept, keep, audio, onAgain }: EndingProps): React.ReactElement {
  const { jobs, nights, visits, trips, why } = result;
  // One and two are words of their own, without a number.
  const [count, ...word] = formatArabicCount(jobs, JOBS).split(' ');
  const level = `«${LEVELS[result.level].name}»`;
  const facts = [
    { label: 'ليالي', value: nights },
    { label: 'مرّات إجت', value: visits },
    { label: 'نزل القاطع', value: trips },
  ];
  return (
    <div className="sz-kah__sheet sz-kah__sheet--end">
      <div className="sz-kah__away">
        <Facade lit={false} mood="sleep" />
      </div>
      <div className="sz-kah__paper">
        <h2>{WHY[why]}</h2>
        <p className="sz-kah__huge">
          <b>{count}</b> {word}
        </p>
        <p className={record ? 'sz-kah__record' : undefined}>{record ? `رقم جديد ${level}!` : `أحسن رقم ${level}: ${best}`}</p>
        <dl className="sz-kah__facts">
          {facts.map(({ label, value }) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <ul className="sz-kah__cloth" aria-label={`سفرة الجيران: ${kept.dishes.length} من ${NEIGHBOURS.length}`}>
          {NEIGHBOURS.map(({ id, dish }) => (
            <li key={id}>
              <Dish of={id} empty={!kept.dishes.includes(id)} />
              {kept.dishes.includes(id) && <span className="sr-only">{dish}</span>}
            </li>
          ))}
        </ul>
        <Levels
          level={kept.level}
          onLevel={(next) => {
            audio.play('plug');
            keep({ ...kept, level: next });
          }}
        />
        <div className="sz-kah__foot">
          <button type="button" onClick={onAgain} className="sz-kah__go">
            كمان مرة
          </button>
          <ShareResult
            result={{
              slug: 'kahraba',
              won: record,
              headline: jobs === 0 ? 'قطعت قبل ما نلحق شي!' : `خلّصت ${formatArabicCount(jobs, JOBS)} قبل ما تقطع!`,
              sides: [{ name: 'ليالي', total: String(nights), faces: [], mine: true }],
              streak: record ? `رقم جديد ${level}!` : null,
              question: 'مين بيلحق أكتر؟',
            }}
            mark={<Bolt />}
            scene={(story) => (
              <div style={{ width: story ? 230 : 160, height: story ? 239 : 166 }}>
                <Facade lit mood="happy" />
              </div>
            )}
          />
        </div>
      </div>
      <GameAppAtEnd />
    </div>
  );
}
