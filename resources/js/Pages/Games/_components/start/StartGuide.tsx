import React from 'react';
import { Button } from '@/Components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/Components/ui/dialog';
import { focusAfterDialog } from '@/Lib/focusAfterDialog';
import { cn } from '@/Lib/utils';
import { LEVELS } from '../../_lib/levels';
import type { Start } from '../../_lib/useStart';
import { useGameWorld } from '../gameWorld';
import ModeSwitch from '../table/ModeSwitch';
import GuideSteps, { type GuideStep } from './GuideSteps';

interface StartGuideProps {
  start: Start;
  steps: readonly GuideStep[];
  /** Without the levels, where they mean nothing: two friends, a deal that is the same for everybody. */
  levelled?: boolean;
  /** The other choices a game asks for before the first move. */
  children?: React.ReactNode;
}

/** Over a game that is opened for the first time: how it is played, and how hard. */
export default function StartGuide({ start, steps, levelled = true, children }: StartGuideProps): React.ReactElement {
  const world = useGameWorld();
  return (
    <Dialog open={start.open} onOpenChange={(open) => !open && start.begin()}>
      <DialogContent
        dir="rtl"
        className={cn(world, 'sz-start text-foreground focus:outline-none')}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (event.currentTarget as HTMLElement).focus();
        }}
        onCloseAutoFocus={focusAfterDialog}
      >
        <DialogTitle className="sz-start__title">كيف منلعب؟</DialogTitle>
        <DialogDescription className="sr-only">شرح اللعبة بالصور</DialogDescription>
        {/* It scrolls on a small phone, so the keyboard must reach it. */}
        <div className="sz-start__steps" role="group" aria-label="خطوات اللعب" tabIndex={0}>
          <GuideSteps steps={steps} />
        </div>
        <div className="sz-start__foot">
          {children}
          {levelled && <ModeSwitch label="الصعوبة" options={LEVELS} value={start.level} onChange={start.setLevel} />}
          <Button onClick={start.begin} className="sz-start__go">
            يلا!
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
