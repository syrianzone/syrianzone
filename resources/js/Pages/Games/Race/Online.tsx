import React from 'react';
import { usePage } from '@inertiajs/react';
import type { CardAction, CardTable } from '@/Domain/cards/types';
import { BarsisRules } from '../_components/Barsis';
import { LudoRules } from '../_components/Ludo';
import OnlineRoom from '../_components/cards/OnlineRoom';
import OnlineRaceTable from '../_components/race/OnlineRaceTable';
import { describeRaceChange } from '../_lib/raceText';
import { useOnlineTable } from '../_lib/useOnlineTable';

/**
 * /games/{ludo,barsis}/play/{code}: one online table. Before the start, the
 * seats with sit buttons and the creator's start; then the board, driven by
 * the server: the viewer rolls and moves on its turn, the computer plays the
 * empty seats and anyone who ran out of time.
 */
export default function Online({ table: initial }: { table: CardTable }): React.ReactElement {
  const user = usePage<{ auth?: { user: { id: number } | null } }>().props.auth?.user ?? null;
  const online = useOnlineTable(initial, user, describeRaceChange);
  const { table, api, busy, syncError, timeLeft, act } = online;
  const send = (action: CardAction) =>
    void act(() => api.act(table.code, table.step, action), action.type === 'roll' ? 'تعذّرت الرمية.' : 'تعذّر تحريك القطعة.');

  return (
    <OnlineRoom online={online} signedIn={!!user} rules={table.game === 'barsis' ? <BarsisRules /> : <LudoRules />} startText="ابدأ">
      <OnlineRaceTable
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
