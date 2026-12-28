import React from 'react';
import { RefreshCw, Settings2 } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/Components/ui/dialog';
import { Switch } from '@/Components/ui/switch';
import { cn } from '@/Lib/utils';
import type { MatchStats } from '../../_lib/scores';
import { useGameWorld } from '../gameWorld';
import HeaderButton from '../HeaderButton';
import HeaderPortal from '../HeaderPortal';
import { GameAppInMenu } from '../match/GameApp';

interface TableMenuProps {
  /** Where the match stands: the totals, the target, the deal. */
  scores: { label: string; value: React.ReactNode; ours?: boolean }[];
  /** Matches finished on this device, in a game against somebody. */
  stats?: MatchStats;
  /** How the cards look, in a game that has them. */
  large?: boolean;
  onLarge?: () => void;
  onNew: () => void;
  newLabel?: string;
  /** A choice only this game has. */
  children?: React.ReactNode;
}

/** The one menu of a table: where the match stands, how the cards look, and a new match. */
export default function TableMenu({ scores, stats, large = false, onLarge, onNew, newLabel = 'مباراة جديدة', children }: TableMenuProps): React.ReactElement {
  const world = useGameWorld();
  return (
    <HeaderPortal>
      <Dialog>
        <DialogTrigger asChild>
          <HeaderButton icon={Settings2}>خيارات</HeaderButton>
        </DialogTrigger>
        <DialogContent dir="rtl" className={cn(world, 'max-h-[85dvh] gap-5 overflow-y-auto text-foreground sm:max-w-md')}>
          <DialogHeader className="text-start sm:text-start">
            <DialogTitle>خيارات</DialogTitle>
            <DialogDescription className="sr-only">النتيجة، وطريقة اللعب، ولعبة جديدة</DialogDescription>
          </DialogHeader>
          <dl className="flex flex-wrap justify-around gap-x-4 gap-y-3 text-center">
            {scores.map(({ label, value, ours }) => (
              <div key={label} className={cn('flex flex-col-reverse', ours && 'text-primary')}>
                <dt className="text-sm font-bold">{label}</dt>
                <dd className="font-display text-3xl font-extrabold leading-tight">
                  <bdi dir="ltr">{value}</bdi>
                </dd>
              </div>
            ))}
          </dl>
          {stats && (
            <p className="text-center text-sm font-bold">
              فزت <bdi>{stats.wins}</bdi> من <bdi>{stats.played}</bdi> على هذا الجهاز
            </p>
          )}
          {children}
          {onLarge && (
            <label className="flex min-h-11 cursor-pointer items-center justify-between gap-3 text-base font-bold">
              أرقام كبيرة على الورق
              <Switch checked={large} onCheckedChange={onLarge} />
            </label>
          )}
          <GameAppInMenu />
          <DialogClose asChild>
            <Button onClick={onNew} className="h-12 rounded-full text-base font-bold">
              <RefreshCw className="size-5" />
              {newLabel}
            </Button>
          </DialogClose>
        </DialogContent>
      </Dialog>
    </HeaderPortal>
  );
}
