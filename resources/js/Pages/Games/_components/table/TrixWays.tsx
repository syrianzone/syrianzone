import React from 'react';
import { TABLE_NAMES, bothNames } from '../../_lib/cast';
import { SeatFace } from './Kingdom';

const WAYS = [
  { teams: true, label: 'شراكة', sides: [[0, 2], [1, 3]], said: `أنت و${TABLE_NAMES[2]} مقابل ${bothNames(TABLE_NAMES[1], TABLE_NAMES[3])}` },
  { teams: false, label: 'فردي', sides: [[0], [1], [2], [3]], said: 'كل لاعب لنفسه' },
];

/** Before the first match: with مكدوس against the other two, or everyone alone. The faces show who is with whom. */
export default function TrixWays({ onPick }: { onPick: (teams: boolean) => void }): React.ReactElement {
  return (
    <div className="sz-ways" role="group" aria-label="طريقة اللعب">
      {WAYS.map(({ teams, label, sides, said }) => (
        <button key={label} type="button" onClick={() => onPick(teams)} className="sz-ways__key">
          <span className="sz-ways__sides" aria-hidden="true">
            {sides.map((seats) => (
              <span key={seats[0]} className="sz-ways__side">
                {seats.map((seat) => (
                  <span key={seat} className="sz-king__face">
                    <SeatFace seat={seat} />
                  </span>
                ))}
              </span>
            ))}
          </span>
          {label}
          <span className="sr-only">، {said}</span>
        </button>
      ))}
    </div>
  );
}
