import React from 'react';
import type { View } from '../../_lib/kahraba/scene';
import type { News } from '../../_lib/kahraba/levels';
import { THINGS, type ThingId } from '../../_lib/kahraba/things';
import { Amps } from './Amps';
import { Art } from './Art';
import { Person } from './family';
import { Breaker } from './Panel';

/** What is new tonight, and the one thing to know about it. */
const LESSONS: Readonly<Record<News, { words: string; picture: ThingId | 'breaker' | 'neighbour' }>> = {
  plug: { words: 'لمسة بتشغّل، ولمسة بتطفّي', picture: 'washer' },
  breaker: { words: 'أكتر من 10 أمبير؟ بينزل القاطع!', picture: 'breaker' },
  iron: { words: 'بس تخلص شيلوها، قبل ما يحترق القميص!', picture: 'iron' },
  lift: { words: 'إذا قطعت وحدا جوّا، شدّوا الحبل: لمسات ورا بعض!', picture: 'lift' },
  pump: { words: 'الدينمو بيشتغل بس لما تجي المي', picture: 'pump' },
  battery: { words: 'اشحنوها، بتشغّل التلفزيون والموبايلات بالعتمة', picture: 'battery' },
  surge: { words: 'قوي الضو؟ شيلوا التلفزيون والبراد فوراً!', picture: 'tv' },
  neighbour: { words: 'وصلة صغيرة للجار، بيرجّعلكم شمعة', picture: 'neighbour' },
  dryer: { words: 'السشوار لحالو بياكل 5!', picture: 'dryer' },
};

function Picture({ of }: { of: (typeof LESSONS)[News]['picture'] }): React.ReactElement {
  if (of === 'breaker') return <Breaker />;
  if (of === 'neighbour') return <Person who="neighbour" mood="happy" />;
  return <Art id={of} riding />;
}

/** What the family needs tonight. The night waits until it is read. */
export function NightCard({ night, title, news, needs }: Pick<View, 'night' | 'title' | 'news' | 'needs'>): React.ReactElement {
  const lesson = news && LESSONS[news];
  return (
    <div className="sz-kah__veil">
      <div className="sz-kah__card" role="group" aria-labelledby="sz-kah-night sz-kah-title">
        <p id="sz-kah-night" className="sz-kah__number">
          الليلة {night + 1}
        </p>
        <h2 id="sz-kah-title">{title}</h2>
        <ul className="sz-kah__wanted">
          {needs.map((id) => (
            <li key={id}>
              <Art id={id} riding />
              <span className="sr-only">{`${THINGS[id].name}، ${THINGS[id].amps} أمبير`}</span>
              <Amps id={id} />
            </li>
          ))}
        </ul>
        {lesson && (
          <p className="sz-kah__lesson">
            <span className="sz-kah__lit sz-kah__picture" aria-hidden="true">
              <Picture of={lesson.picture} />
            </span>
            {lesson.words}
          </p>
        )}
        <button type="button" data-place="card" className="sz-kah__go">
          يلا!
        </button>
      </div>
    </div>
  );
}
