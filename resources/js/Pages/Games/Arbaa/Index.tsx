import React from 'react';

import MainLayout from '@/Layouts/MainLayout';
import GameShell from '../_components/GameShell';
import Arbaa, { ArbaaRules } from '../_components/Arbaa';
import './styles.css';

export default function Index() {
  return (
    <MainLayout>
      <GameShell slug="arbaa" width="narrow" rules={<ArbaaRules />}>
        <Arbaa />
      </GameShell>
    </MainLayout>
  );
}
