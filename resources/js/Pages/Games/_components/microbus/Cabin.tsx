import React, { useEffect } from 'react';
import type { BusAudio } from '../../_lib/microbus/busAudio';
import type { Kept } from '../../_lib/microbus/kept';
import type { Place, Result } from '../../_lib/microbus/scene';
import { useRide } from '../../_lib/microbus/useRide';
import type { CarKind } from '../../_lib/microbus/writings';
import { useFocusRescue } from '../../_lib/useFocusRescue';
import { cn } from '@/Lib/utils';
import { BusBar } from './BusBar';
import { Car } from './Car';
import { CityCard } from './CityCard';
import { Pointer } from './Pointer';
import { Seat } from './Seat';
import { Shelf } from './Shelf';
import { Dog, Hen } from './Things';

const KINDS: readonly CarKind[] = ['truck', 'suzuki', 'tuk', 'saba', 'van'];

const pressed = ({ target }: React.SyntheticEvent): Place | undefined => (target as Element).closest<HTMLElement>('[data-place]')?.dataset.place as Place | undefined;

interface CabinProps {
  kept: Kept;
  keep: (kept: Kept) => void;
  audio: BusAudio;
  best: number;
  onRiders: (riders: number) => void;
  onEnd: (result: Result) => void;
}

const ROWS = [0, 1, 2];

/** The ride, from the seat behind the driver. Fingers count as they come down; the keyboard clicks. */
export function Cabin({ kept, keep, audio, best, onRiders, onEnd }: CabinProps): React.ReactElement {
  const stage = useFocusRescue<HTMLDivElement>(['.sz-bus__tray']);
  const { view, press, measured } = useRide({ stage, kept, keep, audio, onEnd });
  const { riders, seats, shout, rising, card, hen, finger } = view;
  useEffect(() => onRiders(riders), [onRiders, riders]);
  const onPointerDown = (event: React.PointerEvent): void => {
    const place = pressed(event);
    if (place && event.button === 0) press(place);
  };
  const onClick = (event: React.MouseEvent): void => {
    const place = pressed(event);
    if (place && event.detail === 0) press(place);
  };
  /** A mouse or a finger leaves the keyboard's place alone. */
  const onMouseDown = (event: React.MouseEvent): void => {
    if (pressed(event)) event.preventDefault();
  };

  return (
    <div ref={stage} className={cn('sz-bus__ride sz-bus__sounds', view.party && 'sz-bus__ride--party')} onPointerDown={onPointerDown} onMouseDown={onMouseDown} onClick={onClick}>
      <BusBar riders={riders} lives={view.lives} driver={view.driver} best={best} riding />
      <canvas className="sz-bus__canvas" aria-hidden="true" />
      <p role="status" className="sr-only">
        {view.news}
      </p>
      <div data-place="window" className="sz-bus__window">
        <p key={shout.id} aria-hidden="true" className={cn('sz-bus__shout', `sz-bus__shout--${shout.kind}`, shout.on && 'sz-bus__shout--on')}>
          {shout.text}
        </p>
        <button type="button" data-place="dog" aria-label="الكلب" className="sz-bus__dog">
          <Dog />
        </button>
      </div>
      <div className="sz-bus__cabin" data-focus-group="seats">
        {ROWS.map((row) => (
          <div key={row} className="sz-bus__row">
            {seats.slice(row * 3, row * 3 + 3).map((seat, i) => (
              <Seat key={i} at={row * 3 + i} seat={seat} rising={rising.filter(({ at }) => at === row * 3 + i)} />
            ))}
          </div>
        ))}
      </div>
      <Shelf view={view} />
      {hen && (
        <button key={hen} type="button" data-place="hen" aria-label="الدجاجة" className="sz-bus__hen">
          <Hen />
        </button>
      )}
      {finger && <Pointer stage={stage} to={finger} measured={measured} />}
      {card && <CityCard {...card} />}
      <div className="sz-bus__air" aria-hidden="true" />
      <div hidden>
        {KINDS.map((kind) => (
          <span key={kind} data-car={kind}>
            <Car kind={kind} />
          </span>
        ))}
      </div>
    </div>
  );
}
