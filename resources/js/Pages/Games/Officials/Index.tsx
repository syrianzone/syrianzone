import React from 'react';

import MainLayout from '@/Layouts/MainLayout';
import GameShell from '../_components/GameShell';
import Officials, { OfficialsRules, type OfficialsProps } from '../_components/Officials';

export default function Index(props: OfficialsProps) {
  return (
    <MainLayout>
      <GameShell slug="officials" width="narrow" rules={<OfficialsRules />}>
        <Officials {...props} />
      </GameShell>
    </MainLayout>
  );
}
