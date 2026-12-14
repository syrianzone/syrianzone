import React from 'react';

import MainLayout from '@/Layouts/MainLayout';
import GameShell from '../_components/GameShell';
import ChessGame, { ChessRules } from '../_components/Chess';
import { useChessEdition } from '../_components/chess/edition';
import './styles.css';

export default function Index() {
  const { edition } = useChessEdition();
  return (
    <MainLayout>
      <GameShell slug="chess" edition={edition} width={edition ? 'default' : 'narrow'} rules={<ChessRules />}>
        <ChessGame />
      </GameShell>
    </MainLayout>
  );
}
