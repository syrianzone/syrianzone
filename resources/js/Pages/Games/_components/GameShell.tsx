import React, { useState } from 'react';
import { BookOpen, Maximize2, Minimize2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/Components/ui/dialog';
import { PageBreadcrumbs, PageShell, type Crumb, type ShellWidth } from '@/Components/layout';
import { GameHeaderActions } from './gameHeaderActions';
import HeaderButton from './HeaderButton';
import { gameBySlug } from '../../../Domain/games/games';
import { useFocusMode } from '@/Contexts/FocusModeContext';

interface Props {
  /**
   * The game's slug in `Domain/games/games.ts`. Its title and icon come from the
   * registry, so renaming a game is one edit rather than one per page.
   */
  slug: string;
  /** A game edition can supply its own heading, home link and scoped styling. */
  edition?: { title: string; path: string; className: string };
  /**
   * Canonical page column width: a single square board fits in `narrow` (48rem),
   * card tables and map games use `default` (76rem).
   */
  width?: Extract<ShellWidth, 'narrow' | 'default'>;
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
  /** Keep game actions on a single scrollable row on phones. */
  scrollActionsOnMobile?: boolean;
  /**
   * Crumbs below the game, for a page inside it (an online match): the game's
   * crumb then links to `/games/<slug>`.
   */
  trail?: Crumb[];
  /** A line under the title, e.g. which match this is. */
  subtitle?: React.ReactNode;
  children: React.ReactNode;
}

// Chrome shared by every /games/<slug> page: a back link to the hub, the game
// title, a rules button, the focus toggle, whatever buttons the game portals in,
// and the game itself. Keeping this out of each game means a new subgame gets
// consistent navigation for free.
export default function GameShell({
  slug,
  edition,
  width = 'narrow',
  rules,
  fit,
  hideFocusToggle = false,
  scrollActionsOnMobile = false,
  trail,
  subtitle,
  children,
}: Props) {
  const { title: defaultTitle, icon: Icon } = gameBySlug(slug);
  const title = edition?.title ?? defaultTitle;
  // Filled once the header slot mounts; a game portals its own buttons into it.
  const [actions, setActions] = useState<HTMLDivElement | null>(null);
  const { focus, setFocus } = useFocusMode();

  // The navbar is non-sticky on games and hidden in focus mode, so the viewport
  // is 4rem taller then. The class strings are literal so Tailwind keeps them.
  const fillHeight = focus ? 'h-[100svh]' : 'h-[calc(100svh-var(--sz-navbar-h))]';
  const minHeight = focus ? 'min-h-[100svh]' : 'min-h-[calc(100svh-var(--sz-navbar-h))]';

  return (
    <div
      className={`${fit ? `flex ${fillHeight} flex-col overflow-hidden` : minHeight} bg-background text-foreground ${edition?.className ?? ''}`}
      dir="rtl"
    >
      <GameHeaderActions.Provider value={actions}>
        <PageShell
          width={width}
          className={fit ? 'flex min-h-0 flex-1 flex-col py-3' : 'py-6'}
        >
          {!focus && (
            <PageBreadcrumbs
              items={[
                { label: 'الألعاب', href: '/games' },
                trail?.length ? { label: title, href: edition?.path ?? `/games/${slug}` } : { label: title },
                ...(trail ?? []),
              ]}
              className="mb-2.5 shrink-0"
            />
          )}

          <div className={`${fit ? 'mb-2' : 'mb-5'} flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2`}>
            {!focus && (
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-border/60 bg-card/60">
                <Icon className="h-7 w-7" />
              </span>
            )}
            {subtitle && !focus ? (
              <div className="min-w-0 flex-1">
                <h1 className="font-display text-2xl font-extrabold tracking-tight">{title}</h1>
                <p className="mt-0.5 text-sm font-medium text-muted-foreground">{subtitle}</p>
              </div>
            ) : (
              <h1 className={focus ? "sr-only" : "min-w-0 flex-1 font-display text-2xl font-extrabold tracking-tight"}>{title}</h1>
            )}

            {/* Let the rules sit beside the title when they are the only action. */}
            <div
              className={`flex items-center gap-2 ${
                focus
                  ? 'ms-auto'
                  : scrollActionsOnMobile
                    ? 'ms-auto justify-end max-sm:has-[>div:not(:empty)]:w-full max-sm:has-[>div:not(:empty)]:justify-start'
                    : 'w-full justify-end sm:w-auto'
              } ${
                scrollActionsOnMobile
                  ? 'min-w-0 max-sm:gap-1.5 max-sm:overflow-x-auto max-sm:overscroll-x-contain max-sm:py-0.5 max-sm:no-scrollbar max-sm:[&_button]:whitespace-nowrap max-sm:[&_button]:px-2.5 max-sm:[&_button]:py-1.5 max-sm:[&_button]:text-[11.5px] max-sm:[&_button>svg]:size-3.5 max-sm:[&_button>svg]:shrink-0'
                  : ''
              }`}
            >
              <div
                ref={setActions}
                className={`flex flex-wrap items-center gap-2 ${scrollActionsOnMobile ? 'max-sm:contents' : ''}`}
              />
              {rules && (
                <Dialog>
                  <DialogTrigger asChild>
                    <HeaderButton icon={BookOpen}>القوانين</HeaderButton>
                  </DialogTrigger>
                  <DialogContent dir="rtl" className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
                    <DialogHeader className="text-start sm:text-start">
                      <DialogTitle>قوانين {title}</DialogTitle>
                      <DialogDescription className="sr-only">شرح قواعد وطريقة لعب {title}</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-3 text-sm leading-relaxed text-foreground">{rules}</div>
                  </DialogContent>
                </Dialog>
              )}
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
          </div>

          {fit ? <div className="flex min-h-0 flex-1 flex-col">{children}</div> : children}
        </PageShell>
      </GameHeaderActions.Provider>
    </div>
  );
}
