import React, { useLayoutEffect, useState } from 'react';
import { Link } from '@inertiajs/react';
import { BookOpen, ChevronRight, Maximize2, Minimize2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/Components/ui/dialog';
import { PageBreadcrumbs, PageShell, type Crumb, type ShellWidth } from '@/Components/layout';
import { GameHeaderActions, GameHeaderScore } from './gameHeaderActions';
import HeaderButton from './HeaderButton';
import SoundToggle from './SoundToggle';
import { enterSoundWorld, playSound } from '../_lib/gameSounds';
import { gameBySlug } from '../../../Domain/games/games';
import { useFocusMode } from '@/Contexts/FocusModeContext';
import { cn } from '@/Lib/utils';
import { GameWorld } from './gameWorld';
import '@/Domain/games/world/world.css';

interface Props {
  /**
   * The game's slug in `Domain/games/games.ts`. Its title and icon come from the
   * registry, so renaming a game is one edit rather than one per page.
   */
  slug: string;
  /** Optional game palette shared with the portalled rules dialog. */
  palette?: string;
  /**
   * The game plays in its own colour, `.sz-world--<slug>` in
   * `Domain/games/world/world.css`: the page, the header and the dialogs take it.
   */
  world?: boolean;
  /**
   * Canonical page column width: a single square board fits in `narrow` (48rem),
   * card tables and map games use `default` (76rem).
   */
  width?: Extract<ShellWidth, 'narrow' | 'default'>;
  /** The game shows its score (`ScorePortal`) from the first screen, so the header keeps the place for it before the game has started. */
  scored?: boolean;
  /** The game's rules, shown behind a "القوانين" button when supplied. */
  rules?: React.ReactNode;
  /**
   * Fill the viewport instead of scrolling: the page becomes a fixed-height
   * column and the child gets the leftover space. Games whose table must not
   * scroll (the card tables) set this.
   */
  fit?: boolean;
  /** Hide the focus-mode toggle when a game does not benefit from hiding site chrome. */
  hideFocusToggle?: boolean;
  /**
   * Crumbs below the game, for a page inside it (an online match): the game's
   * crumb then links to `/games/<slug>`.
   */
  trail?: Crumb[];
  /** A line under the title, e.g. which match this is. */
  subtitle?: React.ReactNode;
  children: React.ReactNode;
}

// On phones a game with four buttons sets them tighter, so they stay on one row.
const FOUR_ON_ONE_ROW =
  'max-sm:has-[>:nth-child(4)]:gap-1 max-sm:[&:has(>:nth-child(4))>button]:gap-1 max-sm:[&:has(>:nth-child(4))>button]:px-2 max-sm:[&:has(>:nth-child(4))>button]:text-[11.5px] max-sm:[&:has(>:nth-child(4))>button>svg]:size-3.5';

// In a world the header is one row on a phone: every action is a round icon that
// keeps its name for screen readers and as a tooltip.
const ICONS_ON_PHONES =
  'ms-auto phone:gap-0.5 phone:[&_button]:size-10 phone:[&_button]:justify-center phone:[&_button]:rounded-full phone:[&_button]:border-0 phone:[&_button]:bg-transparent phone:[&_button]:p-0 phone:[&_button]:text-foreground phone:[&_button>svg]:size-5 phone:[&_button>span]:sr-only phone:[&_a]:size-10 phone:[&_a]:justify-center phone:[&_a]:rounded-full phone:[&_a]:border-0 phone:[&_a]:bg-transparent phone:[&_a]:p-0 phone:[&_a]:text-foreground phone:[&_a>svg]:size-5 phone:[&_a>span]:sr-only phone:-me-2.5 max-[21rem]:[&_button]:size-9! max-[21rem]:[&_a]:size-9!';

// Chrome shared by every /games/<slug> page: a back link to the hub, the game
// title, a rules button, the focus toggle, whatever buttons the game portals in,
// and the game itself. Keeping this out of each game means a new subgame gets
// consistent navigation for free.
export default function GameShell({
  slug,
  palette = '',
  world = false,
  width = 'narrow',
  scored = false,
  rules,
  fit,
  hideFocusToggle = false,
  trail,
  subtitle,
  children,
}: Props) {
  const { title, icon: Icon } = gameBySlug(slug);
  const skin = cn(palette, world && `sz-world sz-world--${slug}`);
  // Before the game inside plays its opening.
  useLayoutEffect(() => enterSoundWorld(slug), [slug]);
  // Filled once the header slot mounts; a game portals its own buttons into it.
  const [actions, setActions] = useState<HTMLDivElement | null>(null);
  // In a world, the score a game portals into the band (`ScorePortal`).
  const [score, setScore] = useState<HTMLDivElement | null>(null);
  const { focus, setFocus } = useFocusMode();

  // The navbar is non-sticky on games and hidden in focus mode, so the viewport
  // is 4rem taller then. The class strings are literal so Tailwind keeps them.
  const fillHeight = focus ? 'h-[100svh]' : 'h-[calc(100svh-var(--sz-navbar-h))]';
  const minHeight = focus ? 'min-h-[100svh]' : 'min-h-[calc(100svh-var(--sz-navbar-h))]';

  // The one level above: the game for a page inside it, the hub for the game.
  const up = trail?.length ? { label: title, href: `/games/${slug}` } : { label: 'الألعاب', href: '/games' };

  const header = (
    <>
      {!focus && (
        <PageBreadcrumbs
          items={[
            { label: 'الألعاب', href: '/games' },
            trail?.length ? { label: title, href: `/games/${slug}` } : { label: title },
            ...(trail ?? []),
          ]}
          className={cn('mb-2.5 shrink-0', world && 'max-md:hidden sideways:hidden')}
        />
      )}

      <div
        className={cn(
          'game-heading flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 max-sm:gap-x-2',
          world ? 'lg:flex-nowrap sideways:flex-nowrap' : fit ? 'mb-2' : 'mb-5',
        )}
      >
        {world && !focus && (
          <Link
            href={up.href}
            aria-label={up.label}
            className="-ms-3 -me-1 flex size-10 shrink-0 items-center justify-center rounded-full text-foreground hover:bg-accent [@media(width>=48rem)_and_(height>=30rem)]:hidden"
          >
            <ChevronRight className="size-6" />
          </Link>
        )}
        {!focus && !world && (
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-border/60 bg-card/60">
            <Icon className="h-7 w-7" />
          </span>
        )}
        {subtitle && !focus ? (
          <div className="min-w-0 flex-1 max-sm:flex-auto">
            <h1 className="font-display text-2xl font-extrabold tracking-tight">{title}</h1>
            <p className="mt-0.5 text-sm font-medium text-muted-foreground">{subtitle}</p>
          </div>
        ) : (
          <h1 className={focus ? "sr-only" : cn('flex-1 font-display text-2xl font-extrabold tracking-tight', title.length > 8 && 'max-[24rem]:text-base max-[24rem]:leading-tight', world ? 'min-w-min lg:flex-none sideways:flex-none' : 'min-w-0 max-sm:flex-auto')}>{title}</h1>
        )}

        {/* On phones the rules and the focus toggle stay beside the title and the
            game's own buttons take the row below; a world draws them all as icons
            on the title's row. */}
        <div
          className={cn(
            'flex items-center gap-2',
            focus && 'ms-auto max-sm:[&>button:first-of-type]:ms-auto',
            world ? `lg:order-last sideways:order-last ${ICONS_ON_PHONES}` : 'max-sm:contents',
          )}
        >
          <div
            ref={setActions}
            className={`flex flex-wrap items-center gap-2 ${world ? 'phone:contents' : `max-sm:order-last max-sm:empty:hidden ${FOUR_ON_ONE_ROW}`}`}
          />
          {rules && (
            <Dialog onOpenChange={(open) => open && playSound('page')}>
              <DialogTrigger asChild>
                <HeaderButton icon={BookOpen}>القوانين</HeaderButton>
              </DialogTrigger>
              <DialogContent dir="rtl" className={cn(skin, 'max-h-[85dvh] overflow-y-auto sm:max-w-lg', world && 'text-foreground')}>
                <DialogHeader className="text-start sm:text-start">
                  <DialogTitle>قوانين {title}</DialogTitle>
                  <DialogDescription className="sr-only">شرح قواعد وطريقة لعب {title}</DialogDescription>
                </DialogHeader>
                <div className="space-y-3 text-sm leading-relaxed text-foreground">{rules}</div>
              </DialogContent>
            </Dialog>
          )}
          {world && <SoundToggle />}
          {!hideFocusToggle && (
            <HeaderButton
              icon={focus ? Minimize2 : Maximize2}
              active={focus}
              onClick={() => setFocus(!focus)}
              title={focus ? 'إنهاء وضع التركيز' : 'وضع التركيز: إخفاء الشريط والعنوان'}
            >
              {focus ? 'إنهاء التركيز' : 'تركيز'}
            </HeaderButton>
          )}
        </div>
        {world && <div ref={setScore} className={cn('w-full min-w-0 lg:w-auto lg:flex-1 sideways:w-auto sideways:flex-1', scored ? 'min-h-12' : 'empty:hidden')} />}
      </div>
    </>
  );

  return (
    <div
      className={cn(
        skin,
        world && 'sz-world--page',
        world && fit && 'sz-world--fit',
        fit ? `flex ${fillHeight} flex-col overflow-hidden` : minHeight,
        'bg-background text-foreground',
      )}
      dir="rtl"
    >
      <GameHeaderActions.Provider value={actions}>
        <GameWorld.Provider value={skin}>
          <GameHeaderScore.Provider value={score}>
          {world ? (
            // The band and the table run edge to edge; only the title keeps the page's width.
            // The online tables that scroll share it, so the header stays put when the mode changes.
            <>
              <div className="sz-world__band shrink-0">
                <PageShell width={width} className="pb-3 pt-1.5 md:pt-3 sideways:py-1.5">
                  {header}
                </PageShell>
              </div>
              {fit ? (
                <div className="flex min-h-0 flex-1 flex-col">{children}</div>
              ) : (
                <PageShell width={width} className="game-shell py-6">
                  {children}
                </PageShell>
              )}
            </>
          ) : (
            <PageShell width={width} className={fit ? 'flex min-h-0 flex-1 flex-col py-3' : 'game-shell py-6'}>
              {header}
              {fit ? <div className="flex min-h-0 flex-1 flex-col">{children}</div> : children}
            </PageShell>
          )}
          </GameHeaderScore.Provider>
        </GameWorld.Provider>
      </GameHeaderActions.Provider>
    </div>
  );
}
