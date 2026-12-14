import React from 'react';

import MainLayout from '@/Layouts/MainLayout';
import GameShell from '../_components/GameShell';
import ChessGame, { ChessRules } from '../_components/Chess';
import './styles.css';

export default function Index() {
  return (
    <MainLayout>
      <GameShell slug="chess" width="narrow" scrollActionsOnMobile rules={<ChessRules />}>
        <ChessGame />
      </GameShell>
    </MainLayout>
  );
}
