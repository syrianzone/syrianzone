import React from 'react';

import MainLayout from '@/Layouts/MainLayout';
import GameShell from '../_components/GameShell';
import Microbus, { MicrobusRules } from '../_components/Microbus';

export default function Index(): React.ReactElement {
  return (
    <MainLayout>
      <GameShell slug="microbus" world fit scored width="default" rules={<MicrobusRules />}>
        <Microbus />
      </GameShell>
    </MainLayout>
  );
}
