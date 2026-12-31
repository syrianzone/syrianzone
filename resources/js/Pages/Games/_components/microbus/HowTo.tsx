import React from 'react';
import type { RiderMood } from '../../_lib/microbus/scene';
import { WRITINGS } from '../../_lib/microbus/writings';
import { Car } from './Car';
import { Chip, Note } from './Note';
import { Passenger } from './Passenger';
import { Crowd, Finger, Horn, Mirror } from './Things';
import '../start/steps.css';
import './how-to.css';

const PAINTED = WRITINGS.find(({ kind }) => kind === 'tuk')!;

const Rider = ({ who, mood }: { who: number; mood?: RiderMood }): React.ReactElement => (
  <span className="sz-bus-how__rider">
    <Passenger who={who} mood={mood} />
  </span>
);

/** Touch this. */
const Tapped = ({ children }: { children: React.ReactNode }): React.ReactElement => (
  <span className="sz-bus-how__tapped">
    {children}
    <span className="sz-bus-how__finger">
      <Finger />
    </span>
  </span>
);

const STEPS: readonly { title: string; words: string; picture: React.ReactNode }[] = [
  {
    title: 'راكبين دفعوا 100',
    words: '25 عالواحد، الباقي 50',
    picture: (
      <>
        <Rider who={0} />
        <span className="sz-bus-how__said">
          <Crowd people={2} />
          <Chip value={100} />
        </span>
      </>
    ),
  },
  {
    title: 'الباقي للراكب',
    words: 'لمسة عالـ 50، وبعدها لمسة عالراكب',
    picture: (
      <>
        <Tapped>
          <Note value={50} />
        </Tapped>
        <i>←</i>
        <Tapped>
          <Rider who={0} mood="happy" />
        </Tapped>
      </>
    ),
  },
  {
    title: 'حدا بدّو ينزل',
    words: 'لمسة عليه ليوقف الشوفير',
    picture: (
      <>
        <Tapped>
          <Rider who={5} />
        </Tapped>
        <span className="sz-bus-how__said sz-bus-how__said--call">عاليمين!</span>
      </>
    ),
  },
  {
    title: 'الزمّور',
    words: 'للسيارات المكتوب عليها، وللراكب النايم',
    picture: (
      <>
        <span className="sz-bus-how__horn">
          <Horn />
        </span>
        <Car kind={PAINTED.kind} words={PAINTED} />
      </>
    ),
  },
  { title: 'تلات غلطات', words: 'وبينزّلنا الشوفير', picture: <Mirror lives={2} mood="angry" /> },
];

/** How to play, in five pictures: before the first ride and in the rules. */
export function HowTo(): React.ReactElement {
  return (
    <ol className="sz-bus-how sz-steps">
      {STEPS.map(({ title, words, picture }) => (
        <li key={title}>
          <div className="sz-bus-how__picture" aria-hidden="true">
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
