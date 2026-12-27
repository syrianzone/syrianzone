import React from 'react';

import MainLayout from '@/Layouts/MainLayout';
import GameShell from '../_components/GameShell';
import Kahraba, { KahrabaRules } from '../_components/Kahraba';

export default function Index(): React.ReactElement {
  return (
    <MainLayout>
      <GameShell slug="kahraba" world fit scored width="default" rules={<KahrabaRules />}>
        <Kahraba />
      </GameShell>
    </MainLayout>
  );
}
