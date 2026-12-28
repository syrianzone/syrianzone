import React, { useEffect, useState } from 'react';
import { usePage } from '@inertiajs/react';
import { Cpu, Globe } from 'lucide-react';

import MainLayout from '@/Layouts/MainLayout';
import GameShell from './GameShell';
import HeaderButton from './HeaderButton';
import HeaderPortal from './HeaderPortal';

type Mode = 'device' | 'online';

function initialMode(pageUrl: string): Mode {
  return new URLSearchParams(pageUrl.split('?')[1] ?? '').get('mode') === 'online' ? 'online' : 'device';
}

interface GamePageProps {
  slug: string;
  /** False for a game that asks something before there is a score. */
  scored?: boolean;
  rules: React.ReactNode;
  /** The online lobby, at `?mode=online`. */
  lobby: React.ReactNode;
  /** The game on this device. */
  children: React.ReactNode;
}

/** The page of a game with a world: the table on this device, or its online lobby. The header button switches between them. */
export default function GamePage({ slug, scored = true, rules, lobby, children }: GamePageProps): React.ReactElement {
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
      <GameShell slug={slug} width="default" rules={rules} fit={!online} scored={scored && !online} world>
        <HeaderPortal>
          <HeaderButton
            icon={online ? Cpu : Globe}
            onClick={() => setMode(online ? 'device' : 'online')}
            title={online ? 'العب ضد الحاسوب على هذا الجهاز' : 'العب مع أصحابك أونلاين'}
          >
            {online ? 'ضد الحاسوب' : 'أونلاين'}
          </HeaderButton>
        </HeaderPortal>
        {online ? lobby : children}
      </GameShell>
    </MainLayout>
  );
}
