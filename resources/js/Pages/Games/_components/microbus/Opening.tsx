import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { BusAudio } from '../../_lib/microbus/busAudio';
import { bagOf } from '../../_lib/microbus/chance';
import { CITIES } from '../../_lib/microbus/cities';
import type { Kept } from '../../_lib/microbus/kept';
import { RIDERS } from '../../_lib/microbus/riders';
import { WRITINGS } from '../../_lib/microbus/writings';
import { Album } from './Album';
import { Rear } from './Car';
import { Levels } from './Levels';
import { Way } from './Way';

/** What another kind of car says of itself is not for our bus. */
const OURS = WRITINGS.filter(({ name }) => !/سوزوكي|سابا|كيا|مرسيدس|سايق أجرب/.test(name));

/** Three different passengers. */
function three(): number[] {
  const next = bagOf([...RIDERS.keys()]);
  return [next(), next(), next()];
}

interface OpeningProps {
  kept: Kept;
  keep: (kept: Kept) => void;
  audio: BusAudio;
  onGo: () => void;
}

/** The street of the chosen city, with our bus on it. */
export function Opening({ kept, keep, audio, onGo }: OpeningProps): React.ReactElement {
  const [nextWriting] = useState(() => bagOf(OURS));
  const [bus, setBus] = useState({ who: [0, 1, 2], words: OURS[0], times: 0 });
  const at = CITIES.findIndex(({ id }) => id === kept.city);
  const city = CITIES[at];
  const step = (by: number): void => {
    audio.play('door');
    keep({ ...kept, city: CITIES[(at + by + CITIES.length) % CITIES.length].id });
  };
  return (
    <div className="sz-bus__sheet sz-bus__sheet--start">
      <div className="sz-bus__board sz-bus__sounds">
        <button type="button" aria-label="المحافظة السابقة" onClick={() => step(-1)}>
          <ChevronRight aria-hidden="true" />
        </button>
        <p aria-live="polite">
          <b>{city.name}</b>
          <Way city={city} />
        </p>
        <button type="button" aria-label="المحافظة التالية" onClick={() => step(1)}>
          <ChevronLeft aria-hidden="true" />
        </button>
      </div>
      <button
        type="button"
        aria-label="زمّور"
        className="sz-bus__ours sz-bus__sounds"
        onClick={() => {
          audio.play('honk');
          setBus({ who: three(), words: nextWriting(), times: bus.times + 1 });
        }}
      >
        <span key={bus.times} className={bus.times > 0 ? 'sz-bus__hopping' : undefined}>
          <Rear who={bus.who} words={bus.words} />
        </span>
      </button>
      <Levels
        level={kept.level}
        onLevel={(level) => {
          audio.play('pick');
          keep({ ...kept, level });
        }}
      />
      <div className="sz-bus__foot">
        <button type="button" onClick={onGo} className="sz-bus__go">
          يلا!
        </button>
        <Album caught={kept.writings} audio={audio} />
      </div>
    </div>
  );
}
