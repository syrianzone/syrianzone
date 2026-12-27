import React from 'react';

import MainLayout from '@/Layouts/MainLayout';
import GameShell from '../_components/GameShell';
import Tawla, { TawlaRules } from '../_components/Tawla';

export default function Index(): React.ReactElement {
  return (
    <MainLayout>
      <GameShell slug="tawla" world fit scored width="default" rules={<TawlaRules />}>
        <Tawla />
      </GameShell>
    </MainLayout>
  );
}
