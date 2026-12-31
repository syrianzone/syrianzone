import React from 'react';

import MainLayout from '@/Layouts/MainLayout';
import GameShell from '../_components/GameShell';
import Siniyeh, { SiniyehRules } from '../_components/Siniyeh';

export default function Index(): React.ReactElement {
  return (
    <MainLayout>
      <GameShell slug="siniyeh" world fit scored width="default" rules={<SiniyehRules />}>
        <Siniyeh />
      </GameShell>
    </MainLayout>
  );
}
