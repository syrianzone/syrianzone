import React, { useEffect, useState } from 'react';
import MainLayout from '@/Layouts/MainLayout';
import { PageBody, PageHeader } from '@/Components/layout';
import { GameTileGrid } from '@/Domain/games/GameTile';
import { GAMES } from '@/Domain/games/games';
import DailyTile from './_components/hub/DailyTile';
import HubTile from './_components/hub/HubTile';
import { SCENES, type WorldSlug } from './_components/hub/scenes';
import PlaceRow from './_components/match/PlaceRow';
import { damascusDay, readDaily, type Daily } from './_lib/daily';
import { loadMute, wakeOnGesture } from './_lib/gameAudio';
import { readHubFacts } from './_lib/hubFacts';
import { placeOf } from './_lib/place';
import { totalWins } from './_lib/scores';
import '@/Domain/games/world/world.css';
import './_components/chess/chess.css';
import './_components/match/match.css';
import './_components/race/barsis.css';
import './_components/race/ludo.css';
import './_components/siniyeh/shop.css';
import './_components/tawla/cafe.css';
import './_components/hub/hub.css';

/** In the order they are laid out: `hub.css` fits tall and short ones together. */
const WORLDS: readonly { slug: WorldSlug; tall: boolean }[] = [
  { slug: 'tarneeb', tall: true },
  { slug: 'trix', tall: false },
  { slug: 'barsis', tall: false },
  { slug: 'siniyeh', tall: false },
  { slug: 'ludo', tall: false },
  { slug: 'chess', tall: true },
  { slug: 'arbaa', tall: false },
  { slug: 'tawla', tall: false },
  { slug: 'microbus', tall: false },
  { slug: 'solitare', tall: true },
  { slug: '2048', tall: true },
  { slug: 'kahraba', tall: false },
];

const OTHERS = GAMES.filter(({ slug }) => !(slug in SCENES));

interface Mine {
  day: string;
  daily: Daily;
  wins: number;
  facts: ReturnType<typeof readHubFacts>;
}

/** What this device remembers. Null on the server, and in the browser until the page is there. */
function useMine(): Mine | null {
  const [mine, setMine] = useState<Mine | null>(null);
  useEffect(() => {
    const day = damascusDay();
    setMine({ day, daily: readDaily(day), wins: totalWins(), facts: readHubFacts() });
  }, []);
  return mine;
}

export default function Index(): React.ReactElement {
  const mine = useMine();
  // The tap that opens a game wakes its sound, so its first cards are heard.
  useEffect(() => {
    loadMute();
    return wakeOnGesture();
  }, []);
  return (
    <MainLayout>
      <div className="min-h-[calc(100svh-var(--sz-navbar-h))] bg-background text-foreground" dir="rtl">
        <PageHeader
          title="الألعاب"
          actions={
            mine !== null && mine.wins > 0 ? (
              <div className="sz-hub__place">
                <PlaceRow place={placeOf(mine.wins)} promoted={false} />
              </div>
            ) : undefined
          }
        />
        <PageBody className="space-y-10 pt-1">
          <div className="sz-hub">
            <DailyTile day={mine?.day ?? null} daily={mine?.daily ?? null} />
            {WORLDS.map(({ slug, tall }) => (
              <HubTile key={slug} slug={slug} tall={tall} fact={mine?.facts[slug]} />
            ))}
          </div>
          <section aria-labelledby="other-games">
            <h2 id="other-games" className="mb-5 font-display text-xl font-bold">
              ألعاب أخرى
            </h2>
            <GameTileGrid games={OTHERS} className="grid-cols-3 sm:grid-cols-5" />
          </section>
        </PageBody>
      </div>
    </MainLayout>
  );
}
