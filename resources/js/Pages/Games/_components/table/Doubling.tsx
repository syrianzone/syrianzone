import React, { useState, type CSSProperties } from 'react';
import { cardName, isRed, RANK_LABEL, type Card } from '@/Domain/games/cards';
import PlayingCard from '@/Domain/games/PlayingCard';
import SuitMark from '@/Domain/games/SuitMark';
import { cn } from '@/Lib/utils';
import { doublesText } from '../../_lib/cardOnline';
import { playSound } from '../../_lib/gameSounds';
import { signedPoints } from '../../_lib/points';
import { cardCost, doubleWorth, type Contract } from '../../_lib/trix';
import type { SeatPosition } from './TableParts';
import './doubling.css';

const inRow = (count: number): CSSProperties => ({ '--n': count }) as CSSProperties;
const place = (index: number): CSSProperties => ({ '--i': index }) as CSSProperties;

interface DoublePanelProps {
  /** The reader's cards that may be doubled. */
  cards: Card[];
  contract: Contract;
  large: boolean;
  disabled?: boolean;
  /** Online: the time left. */
  clock?: React.ReactNode;
  onSay: (cards: string[]) => void;
}

/** Before the first card: the reader's king or queens, out of the hand, to be sealed or left alone. */
export function DoublePanel({ cards, contract, large, disabled, clock, onSay }: DoublePanelProps): React.ReactElement {
  const [picked, setPicked] = useState<readonly string[]>(cards.length === 1 ? [cards[0].id] : []);
  const any = picked.length > 0;
  /** The cards the line under them is about: the doubled ones, or all while none is. */
  const meant = any ? cards.filter(({ id }) => picked.includes(id)) : cards;
  const pays = meant.map((card) => cardCost(card, contract) + (any ? doubleWorth(card.id) : 0));
  /** One price for each, or one for all of them when they differ: in الكومبلكس the king lies beside the queens. */
  const each = pays.every((points) => points === pays[0]);
  const sum = (points: number[]): number => (each ? points[0] : points.reduce((all, one) => all + one, 0));

  const toggle = (id: string) => {
    if (disabled) return;
    const on = !picked.includes(id);
    playSound(on ? 'seal' : 'tap');
    setPicked(on ? [...picked, id] : picked.filter((other) => other !== id));
  };

  return (
    <div className="sz-dbl">
      <p className="sz-dbl__title">
        دبل؟
        {clock}
      </p>
      <div className="sz-dbl__cards" style={inRow(cards.length)}>
        {cards.map((card, i) => (
          <div key={card.id} className="sz-dbl__card" style={place(i)}>
            <PlayingCard
              card={card}
              large={large}
              interactive={!disabled}
              picked={picked.includes(card.id)}
              doubled={picked.includes(card.id)}
              onClick={() => toggle(card.id)}
            />
          </div>
        ))}
      </div>
      <p className="sz-dbl__stakes">
        {cards.length > 1 && <span>{!each ? 'كلهن:' : any ? 'كل دبل:' : 'كل بنت:'}</span>}
        <span>
          الآكل{' '}
          <bdi key={sum(pays)} dir="ltr">
            {signedPoints(sum(pays))}
          </bdi>
        </span>
        <span className={any ? undefined : 'invisible'}>
          لك <bdi dir="ltr">{signedPoints(-sum(meant.map(({ id }) => doubleWorth(id))))}</bdi>
        </span>
      </p>
      <div className="sz-dbl__keys">
        <button type="button" disabled={disabled || !any} onClick={() => onSay([...picked])} className="sz-tbl__go">
          دبل
        </button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => {
            playSound('pass');
            onSay([]);
          }}
          className="sz-tbl__bid sz-tbl__bid--quiet"
        >
          بلا دبل
        </button>
      </div>
    </div>
  );
}

interface DoubleRevealProps {
  shown: { card: Card; position: SeatPosition; name: string }[];
  large: boolean;
  onSkip: () => void;
}

/** Everyone has said: the doubled cards turn over together, each with its owner's name, and go back to them. */
export function DoubleReveal({ shown, large, onSkip }: DoubleRevealProps): React.ReactElement {
  return (
    <>
      {/* The live region tells the same. */}
      <div className="sz-dbl__cards sz-dbl__cards--shown" style={inRow(shown.length)} aria-hidden="true">
        {shown.map(({ card, position, name }, i) => (
          <div key={card.id} className={cn('sz-dbl__card', `sz-dbl__card--${position}`)} style={place(i)}>
            <PlayingCard card={card} decorative large={large} doubled />
            <span className="sz-dbl__name" dir="auto">
              {name}
            </span>
          </div>
        ))}
      </div>
      <button type="button" onClick={onSkip} aria-label="كمّل" className="sz-tbl__skip" />
    </>
  );
}

function DoubleMark({ card }: { card: Card }): React.ReactElement {
  return (
    <span className={cn('sz-dbl__mark', isRed(card) && 'sz-dbl__mark--red')} aria-hidden="true">
      <b>
        {RANK_LABEL[card.rank]}
        <SuitMark suit={card.suit} />
      </b>
      <span dir="ltr">×2</span>
    </span>
  );
}

/** The doubled cards of a deal that has ended, each with whoever doubled it: why somebody paid twice. `name` is null for the reader. */
export function SettledDoubles({ doubles }: { doubles: { card: Card; name: string | null }[] }): React.ReactElement | null {
  if (doubles.length === 0) return null;
  return (
    <div className="sz-dbl__settled">
      <p className="sr-only">{doublesText(doubles)}</p>
      {doubles.map(({ card, name }) => (
        <span key={card.id} className="sz-dbl__by" aria-hidden="true">
          <DoubleMark card={card} />
          <bdi>{name ?? 'أنت'}</bdi>
        </span>
      ))}
    </div>
  );
}

/** The doubled cards another player still holds, small and open on the backs of the rest. */
export function OpenDoubles({ cards }: { cards: Card[] }): React.ReactElement | null {
  if (cards.length === 0) return null;
  return (
    <div className="sz-dbl__open">
      {cards.map((card) => (
        <DoubleMark key={card.id} card={card} />
      ))}
      <span className="sr-only" dir="rtl">
        دبل: {cards.map(cardName).join('، ')}
      </span>
    </div>
  );
}
