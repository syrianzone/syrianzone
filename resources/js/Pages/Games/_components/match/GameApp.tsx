import React, { useState } from 'react';
import { X } from 'lucide-react';
import { InstallSteps, useInstall } from '@/Components/InstallCard';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/Components/ui/dialog';
import type { GameApp } from '@/Lib/gameApps';
import { useGameInstallOffer, type InstallGuide } from '@/Lib/installApp';
import { cn } from '@/Lib/utils';
import { useGameWorld } from '../gameWorld';
import './game-app.css';

interface OfferProps {
  game: GameApp;
  guide: InstallGuide;
}

const nameOf = (game: GameApp): string => `${game.title} على شاشتك`;

/** The icon as it will look on the phone, and the words beside it. */
function AppName({ game }: { game: GameApp }): React.ReactElement {
  return (
    <>
      <img src={game.icon} alt="" width={48} height={48} className="sz-app__icon" />
      <span className="sz-app__name">{nameOf(game)}</span>
    </>
  );
}

/** What an iPhone needs: the steps, and a key that says they are done. */
function Steps({ onDone }: { onDone: () => void }): React.ReactElement {
  return (
    <div data-install-steps="" className="sz-app__steps">
      <InstallSteps guide="ios" />
      <button type="button" onClick={onDone} className="sz-app__go">
        أضفتها
      </button>
    </div>
  );
}

function EndOffer({ game, guide }: OfferProps): React.ReactElement {
  const world = useGameWorld();
  const install = useInstall(guide, 'game_end', game);
  // It keeps its room in the panel after the answer, so no key moves under a finger.
  const [answered, setAnswered] = useState(false);
  const [stepsOpen, setStepsOpen] = useState(false);

  const start = async (): Promise<void> => {
    const result = await install.start();
    if (result === 'dismissed') install.snooze();
    if (result === 'steps') setStepsOpen(true);
    else setAnswered(true);
  };

  return (
    <div role="group" aria-label={nameOf(game)} className="sz-app sz-app--end" data-answered={answered || undefined} inert={answered}>
      <AppName game={game} />
      <button type="button" onClick={() => void start()} className="sz-app__go">
        {guide === 'ios' ? 'إضافة' : 'تثبيت'}
      </button>
      <button
        type="button"
        aria-label="ليس الآن"
        className="sz-app__no"
        onClick={() => {
          install.snooze();
          setAnswered(true);
        }}
      >
        <X aria-hidden="true" />
      </button>
      <Dialog open={stepsOpen} onOpenChange={setStepsOpen}>
        <DialogContent dir="rtl" className={cn(world, 'text-foreground sm:max-w-md')}>
          <DialogHeader className="text-start sm:text-start">
            <DialogTitle className="flex items-center gap-3">
              <AppName game={game} />
            </DialogTitle>
            <DialogDescription className="sr-only">خطوات الإضافة إلى الشاشة الرئيسية</DialogDescription>
          </DialogHeader>
          <Steps
            onDone={() => {
              if (!install.confirm()) return;
              setStepsOpen(false);
              setAnswered(true);
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

/**
 * The game as an app of its own, offered when a match is over and never during
 * one. What it offers is settled as the panel opens: nothing joins it later.
 */
export function GameAppAtEnd(): React.ReactElement | null {
  const [offer] = useState(useGameInstallOffer('due'));
  return offer && <EndOffer {...offer} />;
}

function MenuOffer({ game, guide }: OfferProps): React.ReactElement | null {
  const install = useInstall(guide, 'game_menu', game);
  const [done, setDone] = useState(false);
  if (done) return null;
  return (
    <div className="sz-app">
      <AppName game={game} />
      {!install.stepsOpen && (
        <button type="button" onClick={() => void install.start()} className="sz-app__go">
          {guide === 'ios' ? 'إضافة' : 'تثبيت'}
        </button>
      )}
      {install.stepsOpen && <Steps onDone={() => setDone(install.confirm())} />}
    </div>
  );
}

/** The same in the menu, for whoever comes looking for it. */
export function GameAppInMenu(): React.ReactElement | null {
  const offer = useGameInstallOffer('always');
  return offer && <MenuOffer {...offer} />;
}
