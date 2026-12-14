import React, { useEffect, useState } from 'react';
import { usePage } from '@inertiajs/react';
import { Cpu, Globe } from 'lucide-react';

import MainLayout from '@/Layouts/MainLayout';
import type { CardGameSlug } from '@/Domain/cards/types';
import GameShell from '../GameShell';
import HeaderButton from '../HeaderButton';
import HeaderPortal from '../HeaderPortal';
import OnlineLobby from './OnlineLobby';

type Mode = 'computer' | 'online';

function initialMode(pageUrl: string): Mode {
  return new URLSearchParams(pageUrl.split('?')[1] ?? '').get('mode') === 'online' ? 'online' : 'computer';
}

/**
 * /games/tarneeb, /games/trix, /games/ludo and /games/barsis: the offline
 * table against the computer, or (`?mode=online`) the online lobby. The
 * header button switches between them. The card tables fill the viewport
 * (`fit`); the race boards are square and scroll.
 */
export default function CardGamePage({
  game,
  rules,
  fit = true,
  children,
}: {
  game: CardGameSlug;
  rules: React.ReactNode;
  fit?: boolean;
  children: React.ReactNode;
}) {
  const { url } = usePage();
  const [mode, setMode] = useState<Mode>(() => initialMode(url));

  useEffect(() => {
    const address = new URL(window.location.href);
    if (mode === 'online') address.searchParams.set('mode', 'online');
    else address.searchParams.delete('mode');
    if (address.toString() !== window.location.href) window.history.replaceState(window.history.state, '', address.toString());
  }, [mode]);

  const online = mode === 'online';
  return (
    <MainLayout>
      <GameShell slug={game} width="default" rules={rules} fit={fit && !online}>
        <HeaderPortal>
          <HeaderButton
            icon={online ? Cpu : Globe}
            onClick={() => setMode(online ? 'computer' : 'online')}
            title={online ? 'العب ضد الحاسوب على هذا الجهاز' : 'العب مع أصحابك أونلاين'}
          >
            {online ? 'ضد الحاسوب' : 'أونلاين'}
          </HeaderButton>
        </HeaderPortal>
        {online ? <OnlineLobby game={game} /> : children}
      </GameShell>
    </MainLayout>
  );
}
