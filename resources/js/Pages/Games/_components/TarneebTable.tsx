import React, { useEffect, useState } from 'react';
import { readTarneebWay, writeTarneebWay, type TarneebWay } from '../_lib/tarneebWay';
import Tarneeb from './Tarneeb';
import Tarneeb41 from './Tarneeb41';
import ModeSwitch from './table/ModeSwitch';

const WAYS = [
  { value: '41', label: 'سوري 41' },
  { value: 'auction', label: 'مزايدة' },
] as const satisfies readonly { value: TarneebWay; label: string }[];

/** /games/tarneeb against the computer: Syrian 41 first, or the auction game the online tables play. */
export default function TarneebTable(): React.ReactElement {
  const [way, setWay] = useState<TarneebWay | null>(null);
  useEffect(() => setWay(readTarneebWay()), []);

  if (!way) {
    return <div className="py-16 text-center text-sm text-muted-foreground">جاري التوزيع…</div>;
  }
  const Table = way === '41' ? Tarneeb41 : Tarneeb;
  const change = (next: TarneebWay) => {
    writeTarneebWay(next);
    setWay(next);
  };
  return <Table menu={<ModeSwitch options={WAYS} value={way} onChange={change} />} />;
}
