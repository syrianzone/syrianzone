import React from 'react';
import { LEVELS } from '../../_lib/kahraba/levels';

interface LevelsProps {
  level: number;
  onLevel: (level: number) => void;
}

/** How long the power stays, and how long it is away. */
export function Levels({ level, onLevel }: LevelsProps): React.ReactElement {
  return (
    <div className="sz-kah__levels sz-kah__sounds" role="group" aria-label="الصعوبة">
      {LEVELS.map(({ name }, i) => (
        <button key={name} type="button" aria-pressed={i === level} onClick={() => onLevel(i)}>
          {name}
        </button>
      ))}
    </div>
  );
}
