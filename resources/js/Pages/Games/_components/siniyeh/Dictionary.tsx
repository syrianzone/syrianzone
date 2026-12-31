import React, { useRef } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/Components/ui/dialog';
import { focusAfterDialog } from '@/Lib/focusAfterDialog';
import { cn } from '@/Lib/utils';
import atlas from '../../../../../data/atlas-map.json';
import { PLACES, placeOf, type Place } from '../../_lib/siniyeh/dictionary';
import type { CustomerId } from '../../_lib/siniyeh/words';
import { useGameWorld } from '../gameWorld';
import { Person } from '../tawla/People';
import { CUSTOMER_LOOKS } from './looks';
import './dictionary.css';

/** Syria, with one governorate lit and a pin on it: Damascus alone is too small to be seen. */
function Land({ land }: Pick<Place, 'land'>): React.ReactElement {
  const lit = atlas.governorates.find(({ id }) => id === land);
  return (
    <svg viewBox="222 142 690 567">
      <use href="#sz-words-syria" className={cn('sz-words__syria', !lit && 'sz-words__lit')} />
      {lit && (
        <>
          <path className="sz-words__lit" d={lit.d} />
          <circle className="sz-words__pin" cx={lit.label.x} cy={lit.label.y} r="15" />
        </>
      )}
    </svg>
  );
}

interface DictionaryProps {
  open: boolean;
  /** Whose words are asked for; null asks for all of them. */
  who: CustomerId | null;
  /** What was pressed to ask. */
  from: HTMLElement | null;
  onClose: () => void;
}

/** What the customers say, town by town: where in Syria it is said, and what it means. */
export default function Dictionary({ open, who, from, onClose }: DictionaryProps): React.ReactElement {
  const world = useGameWorld();
  const asked = who ? placeOf(who) : undefined;
  const place = useRef<HTMLLIElement>(null);
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent
        dir="rtl"
        className={cn(world, 'max-h-[85dvh] overflow-y-auto text-foreground sm:max-w-lg lg:max-w-3xl')}
        onOpenAutoFocus={(event) => {
          if (!place.current) return;
          event.preventDefault();
          place.current.focus({ preventScroll: true });
          place.current.scrollIntoView({ block: 'center' });
        }}
        onCloseAutoFocus={(event) => {
          focusAfterDialog(event);
          if (from?.isConnected) from.focus({ preventScroll: true });
        }}
      >
        <DialogHeader className="text-start sm:text-start">
          <DialogTitle>القاموس</DialogTitle>
          <DialogDescription className="sr-only">كلمات الزباين، من وين بسوريا وشو معناها</DialogDescription>
        </DialogHeader>
        <svg className="absolute size-0" aria-hidden="true">
          <path id="sz-words-syria" d={atlas.outline} />
        </svg>
        <ul className="sz-words">
          {PLACES.map((at) => (
            <li key={at.town} ref={at === asked ? place : undefined} tabIndex={at === asked ? -1 : undefined} className={cn(at === asked && 'sz-words__asked')}>
              <div className="sz-words__land" aria-hidden="true">
                <Land land={at.land} />
                <span>
                  <Person look={CUSTOMER_LOOKS[at === asked && who ? who : at.who[0]]} mood="happy" />
                </span>
              </div>
              <div>
                <h3>
                  {at.town}
                  {at.area && <span>، {at.area}</span>}
                </h3>
                <dl>
                  {at.words.map(([word, meaning]) => (
                    <div key={word}>
                      <dt>{word}</dt> <dd>{meaning}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  );
}
