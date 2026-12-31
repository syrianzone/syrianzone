import React from 'react';
import { LEVELS } from '../../_lib/microbus/levels';

interface LevelsProps {
  level: number;
  onLevel: (level: number) => void;
}

/** How hard the ride is. */
export function Levels({ level, onLevel }: LevelsProps): React.ReactElement {
  return (
    <div className="sz-bus__levels sz-bus__sounds" role="group" aria-label="السرعة">
      {LEVELS.map(({ name }, i) => (
        <button key={name} type="button" aria-pressed={i === level} onClick={() => onLevel(i)}>
          {name}
        </button>
      ))}
    </div>
  );
}
