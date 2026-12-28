import React from 'react';
import { usePage } from '@inertiajs/react';
import type { CardAction, CardTable } from '@/Domain/cards/types';
import { TarneebRules } from '../_components/Tarneeb';
import { TrixRules } from '../_components/Trix';
import OnlineCardTable from '../_components/cards/OnlineCardTable';
import OnlineRoom from '../_components/cards/OnlineRoom';
import { useOnlineTable } from '../_lib/useOnlineTable';

export default function Online({ table: initial }: { table: CardTable }): React.ReactElement {
  const user = usePage<{ auth?: { user: { id: number } | null } }>().props.auth?.user ?? null;
  const online = useOnlineTable(initial, user);
  const { table, api, busy, syncError, timeLeft, act } = online;
  const send = (action: CardAction) => void act(() => api.act(table.code, table.step, action), 'تعذّر تنفيذ الحركة.');

  return (
    <OnlineRoom online={online} signedIn={!!user} rules={table.game === 'tarneeb' ? <TarneebRules /> : <TrixRules />} startText="وزّع الورق">
      <OnlineCardTable
        table={table}
        busy={busy}
        timeLeft={timeLeft}
        syncError={syncError}
        signedIn={!!user}
        send={send}
        reclaim={() => void act(() => api.reclaim(table.code), 'تعذّر استعادة مقعدك.')}
      />
    </OnlineRoom>
  );
}
