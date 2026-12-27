import React, { useEffect } from 'react';
import type { HouseAudio } from '../../_lib/kahraba/houseAudio';
import type { Kept } from '../../_lib/kahraba/kept';
import type { Place, Result, View } from '../../_lib/kahraba/scene';
import { useHouse } from '../../_lib/kahraba/useHouse';
import { useFocusRescue } from '../../_lib/useFocusRescue';
import { cn } from '@/Lib/utils';
import { Dish } from './Dish';
import { HouseBar } from './HouseBar';
import { Needs } from './Needs';
import { NightCard } from './NightCard';
import { Panel } from './Panel';
import { Pointer } from './Pointer';
import { Rooms } from './Room';
import { Sky } from './Sky';

const pressed = ({ target }: React.SyntheticEvent): Place | undefined => (target as Element).closest<HTMLElement>('button[data-place]')?.dataset.place as Place | undefined;

/** The word that the whole street shouts. */
function Shout({ shout: { id, text, kind, on, dish } }: Pick<View, 'shout'>): React.ReactElement {
  return (
    <div key={id} aria-hidden="true" className={cn('sz-kah__shout', `sz-kah__shout--${kind}`, on && 'sz-kah__shout--on')}>
      {kind === 'came' && (
        <svg viewBox="-100 -100 200 200">
          <path d={Array.from({ length: 32 }, (_, i) => { const [a, r] = [(i * Math.PI) / 16, i % 2 ? 62 : 98]; return `${i ? 'L' : 'M'}${(Math.cos(a) * r).toFixed(1)} ${(Math.sin(a) * r).toFixed(1)}`; }).join('')} />
        </svg>
      )}
      <b>
        {dish && <Dish of={dish} />}
        {text}
      </b>
    </div>
  );
}

interface FlatProps {
  kept: Kept;
  keep: (kept: Kept) => void;
  audio: HouseAudio;
  best: number;
  onJobs: (jobs: number) => void;
  onEnd: (result: Result) => void;
}

/** The nights at home. Fingers count as they come down; the keyboard clicks. */
export function Flat({ kept, keep, audio, best, onJobs, onEnd }: FlatProps): React.ReactElement {
  const stage = useFocusRescue<HTMLDivElement>(['.sz-kah__card', '.sz-kah__panel']);
  const { view, press, measured } = useHouse({ stage, kept, keep, audio, onEnd });
  const { jobs, lamp, street, strip, water, covered, stage: part } = view;
  useEffect(() => onJobs(jobs), [onJobs, jobs]);
  // The night waits for the card, and so does the keyboard. A menu that is open keeps it.
  useEffect(() => {
    const { activeElement } = document;
    if (part === 'card' && (activeElement === document.body || stage.current?.contains(activeElement))) stage.current?.querySelector<HTMLElement>('[data-place="card"]')?.focus({ preventScroll: true });
  }, [stage, part]);
  const onPointerDown = (event: React.PointerEvent): void => {
    const place = pressed(event);
    // The card goes away under the finger: it waits for the whole click, or what is behind it would be clicked.
    if (place && place !== 'card' && event.button === 0) press(place);
  };
  const onClick = (event: React.MouseEvent): void => {
    const place = pressed(event);
    if (place && (event.detail === 0 || place === 'card')) press(place);
  };
  /** A mouse or a finger leaves the keyboard's place alone. */
  const onMouseDown = (event: React.MouseEvent): void => {
    if (pressed(event)) event.preventDefault();
  };

  return (
    <div
      ref={stage}
      className={cn('sz-kah__night sz-kah__sounds', `sz-kah__night--${lamp}`, street && 'sz-kah__night--street', strip && 'sz-kah__night--strip', water && 'sz-kah__night--water', covered && 'sz-kah__night--covered')}
      onPointerDown={onPointerDown}
      onMouseDown={onMouseDown}
      onClick={onClick}
    >
      <HouseBar jobs={jobs} lives={view.lives} best={best} />
      <p role="status" className="sr-only">
        {view.said}
      </p>
      <Sky />
      <Needs needs={view.needs} things={view.things} />
      <Rooms view={view} />
      <Panel view={view} />
      <Shout shout={view.shout} />
      {view.finger && <Pointer stage={stage} to={view.finger} measured={measured} />}
      {part === 'card' && <NightCard {...view} />}
      <div className="sz-kah__air" aria-hidden="true" />
    </div>
  );
}
