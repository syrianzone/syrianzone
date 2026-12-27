import React from 'react';
import { HowTo } from './HowTo';

/** What to do, before the first night of all. */
export function FirstNight({ onGo }: { onGo: () => void }): React.ReactElement {
  return (
    <div className="sz-kah__sheet sz-kah__sheet--how">
      <div className="sz-kah__paper">
        <h2>كيف منلعب؟</h2>
        <HowTo />
        <div className="sz-kah__foot">
          <button type="button" onClick={onGo} className="sz-kah__go">
            يلا!
          </button>
        </div>
      </div>
    </div>
  );
}
