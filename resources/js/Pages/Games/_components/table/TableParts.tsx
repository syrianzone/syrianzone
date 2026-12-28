import React, { type CSSProperties, type RefObject } from 'react';
import { cardName, type Card } from '@/Domain/games/cards';
import PlayingCard from '@/Domain/games/PlayingCard';
import { CourtMark } from '@/Domain/games/SuitMark';
import { cn } from '@/Lib/utils';
import { useLanding, type useCardFlight } from '../../_lib/cardFlight';
import type { Says } from '../../_lib/useBanter';
import { useSoundOn } from '../../_lib/useSoundOn';
import '../table.css';
import './players.css';
import './sideways.css';

/** A whole hand, just dealt. */
const FULL_HAND = 13;

/** Around the table as it is drawn: top, left, right, and the player at the bottom. */
export type SeatPosition = 'n' | 'w' | 'e' | 's';

/**
 * Where the seats sit, counted from the player: the next seat is on the right
 * and the turn goes on that way round, as at a Syrian table.
 */
export const SEAT_POSITIONS: readonly SeatPosition[] = ['s', 'e', 'n', 'w'];
/** Where a place is heard from. */
export const SIDE: Record<SeatPosition, number> = { s: 0, e: 0.5, n: 0, w: -0.5 };

type Departure = ReturnType<typeof useCardFlight>['departure'];

/** A card's place in a fan of `count`: `--o` counts from the middle, `--i` from the left. */
const fanned = (index: number, count: number): CSSProperties =>
  ({ '--o': index - (count - 1) / 2, '--i': index }) as CSSProperties;

interface TableSeatProps {
  position: SeatPosition;
  name: React.ReactNode;
  /** A face, or the first letter of a handle. */
  avatar?: React.ReactNode;
  /** On the reader's side: the avatar wears the lamp's colour. */
  ours?: boolean;
  /** طرنيب 41: the seat's bid, drawn around the avatar. */
  ring?: React.ReactNode;
  /** تركس: the kingdom is theirs, so they wear the crown. */
  king?: boolean;
  /** Where the seat stands, when everyone plays alone. */
  total?: React.ReactNode;
  /** What the player has just said. */
  says?: Says;
  count: number;
  /** What the seat last said or holds: a bid, "باس", the contract it took. */
  note?: React.ReactNode;
  /** Remounts the note, so a new one pops in. */
  noteKey?: string | number;
  turn?: boolean;
  /** What lies open on the seat's cards. */
  open?: React.ReactNode;
  /** Online: how much of the turn is left, 1 to 0, drawn as a line running out under the name. */
  fuse?: number;
}

/** Another player: their cards reaching in from the edge, and a plate with the name and the last word. */
export function TableSeat({ position, name, avatar, ours, ring, king, total, says, count, note, noteKey, turn, open, fuse }: TableSeatProps): React.ReactElement {
  return (
    <div className={cn('sz-tbl__seat', `sz-tbl__seat--${position}`, turn && 'sz-tbl__seat--turn')}>
      <div className="sz-tbl__fan" aria-hidden="true" style={{ '--n': count } as CSSProperties}>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="sz-card sz-card--back" style={fanned(i, count)} />
        ))}
      </div>
      {open}
      <div className="sz-tbl__plate" dir="rtl">
        {avatar && <span className={cn('sz-tbl__avatar', ours && 'sz-tbl__avatar--ours')}>{avatar}</span>}
        {ring}
        <span className="sz-tbl__plate-name" dir="auto">
          {name}
          {total !== undefined && (
            <bdi dir="ltr" className="sz-tbl__plate-total">
              {total}
            </bdi>
          )}
        </span>
        {king && (
          <span className="sz-tbl__crown">
            <CourtMark rank={13} />
            <span className="sr-only">، الملك</span>
          </span>
        )}
        {note !== undefined && note !== '' && (
          <span key={noteKey} className="sz-tbl__plate-note">
            {note}
          </span>
        )}
        {fuse !== undefined && (
          <span className="sz-tbl__fuse" aria-hidden="true" style={{ transform: `scaleX(${Math.min(1, fuse)})` }} />
        )}
      </div>
      {says && (
        <span key={says.key} className="sz-tbl__says" dir="rtl" aria-hidden="true" style={{ animationDuration: `${says.ms}ms` }}>
          {says.text}
        </span>
      )}
    </div>
  );
}

interface TrickSlotProps {
  position: SeatPosition;
  seatName: string;
  card?: Card;
  win: boolean;
  large: boolean;
  doubled?: boolean;
  /** How hard the card is put down, 0 to 1. */
  force: number;
  departure?: Departure;
}

/** One played card, in front of the seat that played it. */
export function TrickSlot({ position, seatName, card, win, large, doubled, force, departure }: TrickSlotProps): React.ReactElement {
  const landing = useLanding(card?.id, departure);
  useSoundOn(card?.id, 'card', { force, pan: SIDE[position] });
  return (
    <div className={cn('sz-tbl__slot', `sz-tbl__slot--${position}`, win && 'sz-tbl__slot--win')}>
      {card && (
        <div ref={landing} key={card.id} className="sz-tbl__played">
          <PlayingCard card={card} decorative large={large} doubled={doubled} />
        </div>
      )}
      {/* The drawn card is decorative; this is what a screen reader hears. */}
      {card && <span className="sr-only">{`${seatName}: ${cardName(card)}${doubled ? '، دبل' : ''}${win ? '، الأعلى' : ''}`}</span>}
    </div>
  );
}

interface TableHandProps {
  cards: Card[];
  large: boolean;
  /** The cards the rules allow now; when that is only some of them, the others step back. */
  legalIds: ReadonlySet<string>;
  selected: string | null;
  /** تركس: the doubled cards, and those that are in the middle of the table for now. */
  doubled?: ReadonlySet<string>;
  lifted?: ReadonlySet<string>;
  onPress: (event: React.PointerEvent, card: Card) => void;
  onTap: (card: Card) => void;
}

/** The player's hand: one arc along the bottom, closing up as cards leave it. */
export function TableHand({ cards, large, legalIds, selected, doubled, lifted, onPress, onTap }: TableHandProps): React.ReactElement {
  useSoundOn(cards.length === FULL_HAND && cards[0].id + cards[FULL_HAND - 1].id, 'deal');
  return (
    <div
      className={cn('sz-tbl__hand', legalIds.size > 0 && legalIds.size < cards.length && 'sz-tbl__hand--choosing')}
      data-focus-group="hand"
      style={{ '--n': Math.max(cards.length, 1) } as CSSProperties}
    >
      {cards.map((card, i) => {
        const legal = legalIds.has(card.id);
        return (
          <div key={card.id} className={cn('sz-tbl__held', lifted?.has(card.id) && 'sz-tbl__held--lifted')} style={fanned(i, cards.length)}>
            <PlayingCard
              card={card}
              large={large}
              interactive={legal}
              picked={selected === card.id}
              doubled={doubled?.has(card.id)}
              className={legal ? 'sz-tbl__playable' : ''}
              onPointerDown={(event) => {
                if (legal) onPress(event, card);
              }}
              onClick={() => onTap(card)}
            />
          </div>
        );
      })}
    </div>
  );
}

interface CardGhostProps {
  drag: { payload: Card; x: number; y: number; w: number };
  ghostRef: RefObject<HTMLDivElement | null>;
  large: boolean;
  doubled?: boolean;
}

/** The card following the finger while it is dragged out to play. */
export function CardGhost({ drag, ghostRef, large, doubled }: CardGhostProps): React.ReactElement {
  return (
    <div
      ref={ghostRef}
      className="sz-tbl__ghost"
      style={{ left: drag.x, top: drag.y, width: drag.w, '--sz-card-w': `${drag.w}px` } as CSSProperties}
    >
      <PlayingCard card={drag.payload} decorative large={large} doubled={doubled} />
    </div>
  );
}
