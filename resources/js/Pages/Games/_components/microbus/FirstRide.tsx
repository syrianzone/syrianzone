import React from 'react';
import { HowTo } from './HowTo';

/** What to do, before the first ride of all. */
export function FirstRide({ onGo }: { onGo: () => void }): React.ReactElement {
  return (
    <div className="sz-bus__sheet sz-bus__sheet--how">
      <div className="sz-bus__paper">
        <h2>كيف منلعب؟</h2>
        <HowTo />
        <div className="sz-bus__foot">
          <button type="button" onClick={onGo} className="sz-bus__go">
            يلا!
          </button>
        </div>
      </div>
    </div>
  );
}
