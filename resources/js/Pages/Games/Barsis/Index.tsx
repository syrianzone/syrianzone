import React from 'react';

import CardGamePage from '../_components/cards/CardGamePage';
import Barsis, { BarsisRules } from '../_components/Barsis';

export default function Index() {
  return (
    <CardGamePage game="barsis" rules={<BarsisRules />} fit={false}>
      <Barsis />
    </CardGamePage>
  );
}
