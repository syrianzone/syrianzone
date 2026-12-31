import React from 'react';

import Chess from '../_components/Chess';
import GamePage from '../_components/GamePage';
import ChessRules from '../_components/chess/ChessRules';
import OnlineLobby from '../_components/chess/OnlineLobby';

export default function Index(): React.ReactElement {
  return (
    <GamePage
      slug="chess"
      rules={<ChessRules />}
      lobby={
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-4">
          <OnlineLobby />
        </div>
      }
    >
      <Chess />
    </GamePage>
  );
}
