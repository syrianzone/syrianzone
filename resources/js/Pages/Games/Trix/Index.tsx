import React from 'react';

import CardGamePage from '../_components/cards/CardGamePage';
import Trix, { TrixRules } from '../_components/Trix';

export default function Index() {
  return (
    <CardGamePage game="trix" rules={<TrixRules />}>
      <Trix />
    </CardGamePage>
  );
}
