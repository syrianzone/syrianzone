import React from 'react';

import CardGamePage from '../_components/cards/CardGamePage';
import { TarneebRules } from '../_components/Tarneeb';
import TarneebTable from '../_components/TarneebTable';

export default function Index() {
  return (
    <CardGamePage game="tarneeb" rules={<TarneebRules />}>
      <TarneebTable />
    </CardGamePage>
  );
}
