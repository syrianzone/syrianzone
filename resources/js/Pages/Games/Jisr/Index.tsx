import React from 'react';
import MainLayout from '@/Layouts/MainLayout';
import GameShell from '../_components/GameShell';
import JisrGame, { JisrRules } from '../_components/jisr/JisrGame';
import './styles.css';

export default function Index() {
  return (
    <MainLayout>
      <GameShell slug="jisr" width="default" rules={<JisrRules />} hideFocusToggle scrollActionsOnMobile>
        <JisrGame />
      </GameShell>
    </MainLayout>
  );
}
