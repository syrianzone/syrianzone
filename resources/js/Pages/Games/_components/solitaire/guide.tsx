import React from 'react';
import PlayingCard from '@/Domain/games/PlayingCard';
import { cn } from '@/Lib/utils';
import type { Card, Suit } from '@/Domain/games/cards';
import { Tapped, type GuideStep } from '../start/GuideSteps';
import OrangeTree from './OrangeTree';

const face = (suit: Suit, rank: number): Card => ({ id: `${suit}${rank}`, suit, rank, faceUp: true });

/** Cards that lie over each other: down a column, or side by side as they are drawn. */
function Cards({ cards, across }: { cards: readonly Card[]; across?: boolean }): React.ReactElement {
  return (
    <span className={cn('sz-solo-how', cards.length > 1 && 'sz-solo-how--small', across && 'sz-solo-how--across')}>
      {cards.map((card) => (
        <PlayingCard key={card.id} card={card} large decorative />
      ))}
    </span>
  );
}

export const SOLITAIRE_STEPS: readonly GuideStep[] = [
  {
    title: 'الهدف: من A لـ K',
    words: 'كل نوع لحالو، وكل ورقة بتطلّع برتقالة على شجرتها',
    picture: (
      <>
        <Cards across cards={[face('H', 1), face('H', 2), face('H', 3)]} />
        <span className="sz-solo-how__tree">
          <OrangeTree suit="H" count={3} still />
        </span>
      </>
    ),
  },
  {
    title: 'بالأعمدة نازل',
    words: 'أصغر بواحد، ولون على لون: أحمر على أسود',
    picture: <Cards cards={[face('S', 8), face('H', 7), face('C', 6)]} />,
  },
  {
    title: 'لمسة عالورقة',
    words: 'بتروح لمطرحها لحالها، والسحب ماشي كمان',
    picture: (
      <Tapped>
        <Cards cards={[face('D', 9)]} />
      </Tapped>
    ),
  },
  {
    title: 'المخزون',
    words: 'لمسة بتعطي ورقة. وبالصعب تلاتة، وما بينلعب غير يلي فوق',
    picture: (
      <>
        <span className="sz-solo-how sz-solo-how--small">
          <span className="sz-card sz-card--back" />
        </span>
        <Cards across cards={[face('C', 4), face('D', 12), face('S', 10)]} />
      </>
    ),
  },
  {
    title: 'العمود الفاضي للملك',
    words: 'ما بينحط فيه غير K. وكل دست هون إله حل',
    picture: (
      <>
        <span className="sz-solo-how sz-solo-how--empty" />
        <Cards cards={[face('S', 13)]} />
      </>
    ),
  },
];
