import React from 'react';
import SuitMark, { CourtMark } from './SuitMark';
import { PIP_LAYOUTS, RANK_LABEL, cardName, isCourt, isRed, type Card } from './cards';

interface PlayingCardProps {
  card: Card;
  /** Force the back — an opponent's hand, or a card with no up/down state of its own. */
  faceDown?: boolean;
  /** True while a dragged card would legally land on this card. */
  dropTarget?: boolean;
  /** The card can be picked up: a grab cursor, and a real button for the keyboard. */
  interactive?: boolean;
  /** Draw a plain box instead of a button — a drag ghost, a decorative stack. */
  decorative?: boolean;
  /**
   * Draw a big corner index over one large picture instead of the pip pattern:
   * the rank stays readable when only the card's edge shows.
   */
  large?: boolean;
  picked?: boolean;
  hinted?: boolean;
  /** تركس: worth twice, with a gold coin on it (`table/doubling.css`). */
  doubled?: boolean;
  /** Extra classes for a board-specific state (a legal-to-play glow, say). */
  className?: string;
  onClick?: () => void;
  onDoubleClick?: () => void;
  onPointerDown?: (e: React.PointerEvent) => void;
}

/**
 * One playing card, face or back. It carries no game rules: the caller decides
 * whether it is up (`card.faceUp`) or forced down (`faceDown`), whether it is
 * interactive, and what a tap does. Sized by the surrounding board, which sets
 * `--sz-card-w`.
 */
export default function PlayingCard({
  card,
  faceDown,
  dropTarget,
  interactive,
  decorative,
  large,
  picked,
  hinted,
  doubled,
  className: extra,
  onClick,
  onDoubleClick,
  onPointerDown,
}: PlayingCardProps) {
  if (faceDown || !card.faceUp) {
    return <div className="sz-card sz-card--back" aria-hidden="true" />;
  }

  const className = `sz-card sz-card--face ${large ? 'sz-card--large' : ''} ${isRed(card) ? 'sz-card--red' : 'sz-card--black'} ${
    interactive ? 'cursor-grab active:cursor-grabbing' : ''
  } ${picked ? 'sz-card--picked' : ''} ${hinted ? 'sz-card--hinted' : ''} ${
    doubled ? 'sz-card--doubled' : ''
  } ${dropTarget ? 'sz-card--drop' : ''} ${extra ?? ''}`;

  // The picked state is exposed by aria-pressed, so the name does not repeat it.
  const accessibleLabel = `${cardName(card)}${doubled ? '، دبل' : ''}`;

  const body = (
    <span aria-hidden="true" className="contents">
      <span className={`sz-card__corner ${card.rank === 10 ? 'sz-card__corner--wide' : ''}`}>
        {RANK_LABEL[card.rank]}
        <SuitMark suit={card.suit} className="sz-card__corner-suit" />
      </span>
      <CardFaceArt card={card} large={large} />
    </span>
  );

  if (decorative) {
    return (
      <div className={className} data-card={card.id} aria-hidden="true">
        {body}
      </div>
    );
  }

  return (
    <button
      type="button"
      data-card={card.id}
      onPointerDown={onPointerDown}
      onClick={(e) => {
        // The card sits inside a clickable pile; without this the same tap
        // would be handled twice and cancel itself out.
        e.stopPropagation();
        onClick?.();
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        onDoubleClick?.();
      }}
      aria-label={accessibleLabel}
      aria-pressed={picked}
      aria-disabled={!interactive || undefined}
      className={className}
    >
      {body}
    </button>
  );
}

/**
 * The body of a card. The large face is one picture running off the corner; the
 * other is the traditional pip arrangement, with one large pip for an ace and a
 * picture for a jack, queen or king.
 */
function CardFaceArt({ card, large }: { card: Card; large?: boolean }) {
  const picture = isCourt(card.rank) ? (
    <CourtMark rank={card.rank} className="sz-card__picture" />
  ) : (
    <SuitMark suit={card.suit} className="sz-card__picture" />
  );
  if (large || card.rank === 1 || isCourt(card.rank)) return picture;

  return (
    <span className="sz-card__pips">
      {PIP_LAYOUTS[card.rank].map((pip, i) => (
        <span
          key={i}
          className={`sz-card__pip ${pip.flip ? 'sz-card__pip--flip' : ''}`}
          style={{ left: `${pip.x}%`, top: `${pip.y}%` }}
        >
          <SuitMark suit={card.suit} className="size-full" />
        </span>
      ))}
    </span>
  );
}
