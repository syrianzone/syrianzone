import React from 'react';

import MainLayout from '@/Layouts/MainLayout';
import GameShell from '../_components/GameShell';
import Solitaire, { SolitaireRules } from '../_components/Solitaire';

export default function Index(): React.ReactElement {
  return (
    <MainLayout>
      <GameShell slug="solitare" world fit scored width="default" rules={<SolitaireRules />}>
        <Solitaire />
      </GameShell>
    </MainLayout>
  );
}
