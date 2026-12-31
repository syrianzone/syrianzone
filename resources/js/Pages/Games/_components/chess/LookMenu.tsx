import React from 'react';
import { Palette } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/Components/ui/dialog';
import { cn } from '@/Lib/utils';
import { useGameWorld } from '../gameWorld';
import HeaderButton from '../HeaderButton';
import LookFields from './LookFields';

/** The board and the pieces, for a page without a table menu: an online game. */
export default function LookMenu(): React.ReactElement {
  const world = useGameWorld();
  return (
    <Dialog>
      <DialogTrigger asChild>
        <HeaderButton icon={Palette} title="مظهر الرقعة والقطع">
          المظهر
        </HeaderButton>
      </DialogTrigger>
      <DialogContent dir="rtl" className={cn(world, 'max-h-[85dvh] gap-5 overflow-y-auto text-foreground sm:max-w-md')}>
        <DialogHeader className="text-start sm:text-start">
          <DialogTitle>مظهر الرقعة والقطع</DialogTitle>
          <DialogDescription className="sr-only">تظهر التغييرات فوراً وتُحفظ على هذا الجهاز</DialogDescription>
        </DialogHeader>
        <LookFields />
      </DialogContent>
    </Dialog>
  );
}
