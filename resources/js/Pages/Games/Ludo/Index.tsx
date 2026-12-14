import React from 'react';

import CardGamePage from '../_components/cards/CardGamePage';
import Ludo, { LudoRules } from '../_components/Ludo';

export default function Index() {
  return (
    <CardGamePage game="ludo" rules={<LudoRules />} fit={false}>
      <Ludo />
    </CardGamePage>
  );
}
