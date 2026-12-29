import React from 'react';
import { Finger } from '../microbus/Things';
import './start.css';
import './steps.css';

export interface GuideStep {
  title: string;
  words: string;
  /** Drawn with the game's own pieces; nothing in it is read out. */
  picture: React.ReactNode;
  /** Under both, as wide as the step: names that the words use. */
  below?: React.ReactNode;
}

/** Touch this. */
export function Tapped({ children }: { children: React.ReactNode }): React.ReactElement {
  return (
    <span className="sz-guide__tapped">
      {children}
      <span className="sz-guide__finger">
        <Finger />
      </span>
    </span>
  );
}

/** How to play, in pictures: before the first game, and at the top of the rules. */
export default function GuideSteps({ steps }: { steps: readonly GuideStep[] }): React.ReactElement {
  return (
    <ol className="sz-guide sz-steps">
      {steps.map(({ title, words, picture, below }) => (
        <li key={title}>
          <div className="sz-guide__picture" dir="ltr" aria-hidden="true">
            {picture}
          </div>
          <p>
            <b>{title}</b>
            {words}
          </p>
          {below}
        </li>
      ))}
    </ol>
  );
}
