import React from 'react';

import CardGamePage from '../_components/cards/CardGamePage';
import Tarneeb, { TarneebRules } from '../_components/Tarneeb';

export default function Index() {
  return (
    <CardGamePage game="tarneeb" rules={<TarneebRules />}>
      <Tarneeb />
    </CardGamePage>
  );
}
