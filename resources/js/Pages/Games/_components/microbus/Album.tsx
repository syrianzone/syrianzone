import React from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/Components/ui/dialog';
import { cn } from '@/Lib/utils';
import { prefersStill } from '../../_lib/cardFlight';
import type { BusAudio } from '../../_lib/microbus/busAudio';
import { WRITINGS, type Writing } from '../../_lib/microbus/writings';
import { useGameWorld } from '../gameWorld';
import { Car } from './Car';

interface AlbumProps {
  /** Names in `WRITINGS`. */
  caught: readonly string[];
  audio: BusAudio;
}

const UNKNOWN = { lines: ['؟'], wide: 60 };

const HOP: Keyframe[] = [{}, { transform: 'translateY(-7px) rotate(-2deg)', offset: 0.25 }, { transform: 'translateY(2px) rotate(1.5deg)', offset: 0.55 }, {}];

function Count({ caught }: { caught: number }): React.ReactElement {
  return (
    <b dir="ltr" className="sz-bus__count">
      {caught}/{WRITINGS.length}
    </b>
  );
}

function Caught({ writing, audio }: { writing: Writing; audio: BusAudio }): React.ReactElement {
  const blow = (event: React.MouseEvent<HTMLButtonElement>): void => {
    audio.play('carHorn', { kind: writing.kind });
    if (!prefersStill()) event.currentTarget.animate(HOP, 400);
  };
  return (
    <button type="button" aria-label={writing.name} onClick={blow}>
      <Car kind={writing.kind} words={writing} />
    </button>
  );
}

/** Every painted car. A caught one blows its own horn. */
export function Album({ caught, audio }: AlbumProps): React.ReactElement {
  const world = useGameWorld();
  const has = ({ name }: Writing): boolean => caught.includes(name);
  const cars = [...WRITINGS.filter(has), ...WRITINGS.filter((writing) => !has(writing))];
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button type="button" className="sz-bus__key">
          <Car kind="truck" />
          الكتابات
          <Count caught={caught.length} />
        </button>
      </DialogTrigger>
      <DialogContent dir="rtl" className={cn(world, 'sz-bus-album')}>
        <DialogHeader className="sz-bus-album__head">
          <DialogTitle>الكتابات</DialogTitle>
          <Count caught={caught.length} />
          <DialogDescription className="sr-only">الكتابات اللي لقطناها عالسيارات، ولمسة على السيارة بتسمّعنا زمّورها</DialogDescription>
        </DialogHeader>
        {/* An empty album has nothing else for the keyboard to scroll by. */}
        <ul tabIndex={0} className="sz-bus__sounds">
          {cars.map((writing) => (
            <li key={writing.name} className={has(writing) ? undefined : 'sz-bus-album__unseen'}>
              {has(writing) ? <Caught writing={writing} audio={audio} /> : <Car kind={writing.kind} words={UNKNOWN} />}
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
