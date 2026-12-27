import React from 'react';
import { Users } from 'lucide-react';
import { castName } from '../../_lib/cast';
import { RIVALS } from '../../_lib/duelMatch';
import { playSound } from '../../_lib/gameSounds';
import type { Kept } from '../../_lib/tawla/kept';
import { KINDS, LEVELS } from '../../_lib/tawla/names';
import Face from '../table/Face';
import { ClosedBox } from './art';

interface ChoiceProps<T> {
  label: string;
  options: readonly { value: T; name: string }[];
  value: T;
  onChoose: (value: T) => void;
}

/** One of two or three, side by side. */
export function Choice<T extends string | number>({ label, options, value, onChoose }: ChoiceProps<T>): React.ReactElement {
  return (
    <div className="sz-tawla__choice" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => {
            playSound('tap');
            if (option.value !== value) onChoose(option.value);
          }}
        >
          {option.name}
        </button>
      ))}
    </div>
  );
}

interface DoorProps {
  kept: Kept;
  /** Something other than what is chosen now. */
  onChoose: (part: Partial<Kept>) => void;
  onSit: (goOn: boolean) => void;
}

/** The café before a match: the box on the table, which game, against whom, and how good they are. */
export function Door({ kept, onChoose, onSit }: DoorProps): React.ReactElement {
  const { kind, mode, rival, level, waiting } = kept;
  const friends = mode === 'friend';
  return (
    <div className="sz-tawla__door">
      <button type="button" className="sz-tawla__box" aria-label="فتح الطاولة" onClick={() => onSit(waiting !== null)}>
        <ClosedBox />
      </button>
      <div className="sz-tawla__choices">
        <Choice label="اللعبة" options={KINDS.map((one) => ({ value: one.kind, name: one.name }))} value={kind} onChoose={(next) => onChoose({ kind: next })} />
        <div className="sz-tawla__rivals" role="group" aria-label="مين مقابلكن؟">
          {RIVALS.map((face, i) => (
            <button
              key={face}
              type="button"
              aria-pressed={!friends && rival === i}
              onClick={() => {
                playSound('tap');
                if (friends || rival !== i) onChoose({ rival: i, mode: 'computer' });
              }}
            >
              <span>
                <Face seat={face} mood={!friends && rival === i ? 'happy' : 'calm'} />
              </span>
              {castName(face)}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={friends}
            onClick={() => {
              playSound('tap');
              if (!friends) onChoose({ mode: 'friend' });
            }}
          >
            <span>
              <Users aria-hidden="true" />
            </span>
            صديق
          </button>
        </div>
        {!friends && <Choice label="المستوى" options={LEVELS.map((one) => ({ value: one.level, name: one.name }))} value={level} onChoose={(next) => onChoose({ level: next })} />}
        <div className="sz-tawla__foot">
          <button type="button" className="sz-tawla__go" onClick={() => onSit(waiting !== null)}>
            {waiting ? 'كمّلوا الدور' : 'يلا!'}
          </button>
          {waiting && (
            <button type="button" className="sz-tawla__other" onClick={() => onSit(false)}>
              من أول وجديد
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
