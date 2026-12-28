import React from 'react';

import Arbaa from '../_components/Arbaa';
import GamePage from '../_components/GamePage';
import ArbaaRules from '../_components/arbaa/ArbaaRules';
import OnlineLobby from '../_components/arbaa/OnlineLobby';

export default function Index(): React.ReactElement {
  return (
    <GamePage
      slug="arbaa"
      rules={<ArbaaRules />}
      lobby={
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
          <OnlineLobby />
        </div>
      }
    >
      <Arbaa />
    </GamePage>
  );
}
