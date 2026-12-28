import React from 'react';
import { BarChart3, Settings2 } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/Components/ui/dialog';
import HeaderButton from './HeaderButton';
import HeaderPortal from './HeaderPortal';
import { useGameWorld } from './gameWorld';
import { cn } from '@/Lib/utils';

interface Props {
  /** What goes behind "الإحصائيات": the live scores and the win/loss record. */
  stats: React.ReactNode;
  /** What goes behind "خيارات": new game, card style, and the mode switch. */
  options: React.ReactNode;
}

// The header buttons both card tables share, dropped into `GameShell`'s header
// slot beside "القوانين". The scores and the options live in modals rather than
// on the page: the table has to fit the viewport, so the header keeps only what
// changes a turn (the contract line) and tucks the rest behind these. The
// content is passed in, since each game scores differently.
export default function GameMenu({ stats, options }: Props) {
  const dialog = cn(useGameWorld(), 'max-h-[85dvh] overflow-y-auto text-foreground sm:max-w-md');
  return (
    <HeaderPortal>
      <Dialog>
        <DialogTrigger asChild>
          <HeaderButton icon={BarChart3}>الإحصائيات</HeaderButton>
        </DialogTrigger>
        <DialogContent dir="rtl" className={dialog}>
          <DialogHeader className="text-start sm:text-start">
            <DialogTitle>الإحصائيات</DialogTitle>
            <DialogDescription className="sr-only">إحصائيات اللعب والنتائج</DialogDescription>
          </DialogHeader>
          {stats}
        </DialogContent>
      </Dialog>

      <Dialog>
        <DialogTrigger asChild>
          <HeaderButton icon={Settings2}>خيارات</HeaderButton>
        </DialogTrigger>
        <DialogContent dir="rtl" className={dialog}>
          <DialogHeader className="text-start sm:text-start">
            <DialogTitle>خيارات</DialogTitle>
            <DialogDescription className="sr-only">خيارات وإعدادات اللعبة</DialogDescription>
          </DialogHeader>
          {options}
        </DialogContent>
      </Dialog>
    </HeaderPortal>
  );
}
