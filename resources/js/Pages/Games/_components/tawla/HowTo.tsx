import React from 'react';
import { cn } from '@/Lib/utils';
import type { Kind, Side } from '../../_lib/tawla/board';
import { WATCHER_NAMES } from '../../_lib/tawla/talk';
import { Finger } from '../microbus/Things';
import { Checker, DieFace } from './art';
import { Person } from './People';
import { Tea } from './Tea';
import { WATCHER_LOOKS } from './watchers';
import '../start/steps.css';
import './how-to.css';

/** A few points of the board, each with what stands on it from the wood up. */
function Row({ points, bow }: { points: readonly (readonly Side[])[]; bow?: readonly (readonly [number, number])[] }): React.ReactElement {
  const wide = points.length;
  return (
    <span className="sz-tawla-how__row" style={{ '--n': wide } as React.CSSProperties}>
      {points.map((stack, i) => (
        <span key={i} className={cn('sz-tawla-how__point', i % 2 === 1 && 'sz-tawla-how__point--light')}>
          {stack.map((side, high) => (
            <span key={high} style={{ '--h': high } as React.CSSProperties}>
              <Checker side={side} />
            </span>
          ))}
        </span>
      ))}
      {bow && (
        <svg viewBox={`0 0 ${wide * 20} 60`} aria-hidden="true">
          {bow.map(([from, to]) => {
            const [a, b] = [from * 20 + 10, to * 20 + 10];
            const down = b > a ? -1 : 1;
            return <path key={`${from}${to}`} d={`M${a} 34Q${(a + b) / 2} ${34 - Math.min(Math.abs(b - a) * 0.45, 30)} ${b} 34m${3 * down} -7l${-3 * down} 7l${6 * down} 0`} />;
          })}
        </svg>
      )}
    </span>
  );
}

const Dies = ({ a, b }: { a: number; b: number }): React.ReactElement => (
  <span className="sz-tawla-how__dice">
    <DieFace value={a} />
    <DieFace value={b} />
  </span>
);

interface Step {
  title: string;
  words: string;
  picture: React.ReactNode;
}

const ALONE: Record<Kind, Step> = {
  mahbouseh: {
    title: 'الحجر الوحيد بينحبس',
    words: 'النزلة فوقو بتوقّفو لحتى يقوموا عنو',
    picture: <Row points={[[], [], [1, 0], [], [0, 0], []]} bow={[[4, 2]]} />,
  },
  franjieh: {
    title: 'الحجر الوحيد بينضرب',
    words: 'بيطلع عالنص، وبيرجع من الأول',
    picture: <Row points={[[], [], [1], [], [0, 0], []]} bow={[[4, 2]]} />,
  },
};

const steps = (kinds: readonly Kind[]): Step[] => [
  {
    title: 'قرقعوا الزهر',
    words: 'كبسة طويلة عالزرّ، ورفع الإصبع بيرميه',
    picture: (
      <>
        <Dies a={6} b={5} />
        <span className="sz-tawla-how__finger">
          <Finger />
        </span>
      </>
    ),
  },
  {
    title: 'كل زهر حركة',
    words: 'لمسة عالحجر، ولمسة عالخانة. والدوبل بيتلعب أربع مرات',
    picture: (
      <>
        <Dies a={3} b={2} />
        <Row points={[[0], [], [], [], [], [0, 0, 0]]} bow={[[5, 2], [5, 3]]} />
      </>
    ),
  },
  ...kinds.map((kind) => ALONE[kind]),
  {
    title: 'البيت، وبعدو برّا',
    words: 'بس يوصلوا الـ 15 عآخر ست خانات، بيطلعوا واحد واحد',
    picture: <Row points={[[0, 0, 0], [0, 0], [0, 0, 0], [0], [0, 0], [0, 0, 0]]} />,
  },
  {
    title: 'الخسران بيدفع الشاي',
    words: 'الدور بكاسة، والمارس بكاستين، والمباراة لـ 3',
    picture: (
      <span className="sz-tawla-how__tea">
        <Tea full />
        <Tea full />
        <Tea full={false} />
      </span>
    ),
  },
  {
    title: `${WATCHER_NAMES[0]} و${WATCHER_NAMES[1]}`,
    words: 'واحد منهن بيفهم بالطاولة، والتاني لأ. مين؟',
    picture: WATCHER_LOOKS.map((look, i) => (
      <span key={i} className="sz-tawla-how__watcher">
        <Person look={look} mood={i === 0 ? 'happy' : 'calm'} />
      </span>
    )),
  },
];

/** How to play, in pictures: the chosen game before the first match, and both in the rules. */
export function HowTo({ kinds }: { kinds: readonly Kind[] }): React.ReactElement {
  return (
    <ol className="sz-tawla-how sz-steps">
      {steps(kinds).map(({ title, words, picture }) => (
        <li key={title}>
          <div className="sz-tawla-how__picture" dir="ltr" aria-hidden="true">
            {picture}
          </div>
          <p>
            <b>{title}</b>
            {words}
          </p>
        </li>
      ))}
    </ol>
  );
}
