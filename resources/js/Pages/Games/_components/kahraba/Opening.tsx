import React, { useState } from 'react';
import type { HouseAudio } from '../../_lib/kahraba/houseAudio';
import type { Kept } from '../../_lib/kahraba/kept';
import { Facade } from './Facade';
import { Levels } from './Levels';

interface OpeningProps {
  kept: Kept;
  keep: (kept: Kept) => void;
  audio: HouseAudio;
  onLit: (lit: boolean) => void;
  onGo: () => void;
}

/** The house from the street. A touch brings the power, and another takes it. */
export function Opening({ kept, keep, audio, onLit, onGo }: OpeningProps): React.ReactElement {
  const [lit, setLit] = useState(false);
  const turn = (): void => {
    audio.play(lit ? 'went' : 'came');
    setLit(!lit);
    onLit(!lit);
  };
  return (
    <div className="sz-kah__sheet sz-kah__sheet--start">
      <button type="button" aria-label="كهربا البناية" aria-pressed={lit} className="sz-kah__ours sz-kah__sounds" onClick={turn}>
        <Facade lit={lit} mood={lit ? 'happy' : 'calm'} />
        <b key={String(lit)} className={lit ? 'sz-kah__cry sz-kah__cry--came' : 'sz-kah__cry'} aria-hidden="true">
          {lit ? 'إجت!!' : 'قطعت…'}
        </b>
      </button>
      <Levels
        level={kept.level}
        onLevel={(level) => {
          audio.play('plug');
          keep({ ...kept, level });
        }}
      />
      <div className="sz-kah__foot">
        <button type="button" onClick={onGo} className="sz-kah__go">
          يلا!
        </button>
      </div>
    </div>
  );
}
