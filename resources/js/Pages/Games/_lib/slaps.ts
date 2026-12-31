import { RANKS, type Card, type Suit } from '@/Domain/games/cards';
import { canDouble, type Contract } from './trix';

// Which cards are worth slapping on the table instead of sliding them in.

/** In طرنيب: a card that cuts, and every card of the last trick. */
export const slapsTrump = (trump: Suit | null, lead: Suit | undefined, tricksDone: number) => (card: Card): boolean =>
  tricksDone >= RANKS - 1 || (card.suit === trump && lead !== trump);

/** In تركس: the cards nobody wants to be left with, which are those worth doubling. */
export const slapsFeared = (contract: Contract) => (card: Card): boolean => canDouble(card, contract);
