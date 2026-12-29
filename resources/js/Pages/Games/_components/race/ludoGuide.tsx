import React from 'react';
import { Tapped, type GuideStep } from '../start/GuideSteps';
import Die from './Die';
import RacePiece, { pieceColour } from './RacePiece';

const [RED, GREEN] = [0, 1];

interface Pane {
  /** The pieces that stand on it, by colour. */
  on?: readonly number[];
  star?: boolean;
  /** Somebody is on the way over it. */
  passed?: boolean;
  /** A pane in a colour: where it starts, or its way home. */
  colour?: number;
}

/** A few panes of the track. */
function Way({ panes }: { panes: readonly Pane[] }): React.ReactElement {
  return (
    <span className="sz-ludo-how">
      {panes.map(({ on = [], star, passed, colour }, i) => (
        <span key={i} className="sz-ludo-how__pane" style={colour === undefined ? undefined : { background: pieceColour('ludo', colour) }}>
          {star && <b>★</b>}
          {passed && <i>→</i>}
          {on.map((look, k) => (
            <span key={k} className={on.length > 1 ? 'sz-ludo-how__two' : undefined}>
              <RacePiece game="ludo" look={look} />
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}

const Rolled = ({ value }: { value: number }): React.ReactElement => (
  <span className="sz-ludo-how__die">
    <Die value={value} throws={0} />
  </span>
);

export const LUDO_STEPS: readonly GuideStep[] = [
  {
    title: 'ستة لتطلع القطعة',
    words: 'من البيت للخانة الملوّنة. والستة إلها رمية تانية',
    picture: (
      <>
        <Rolled value={6} />
        <Way panes={[{ colour: RED, on: [RED] }, {}]} />
      </>
    ),
  },
  {
    title: 'لمسة عالقطعة',
    words: 'بتمشي قد ما طلع بالزهر، والاختيار إلكن',
    picture: (
      <>
        <Rolled value={2} />
        <Tapped>
          <Way panes={[{}, { on: [RED] }]} />
        </Tapped>
      </>
    ),
  },
  {
    title: 'الأكل',
    words: 'الوقفة على قطعة غيركن بترجّعها عالبيت من الأول',
    picture: <Way panes={[{ on: [RED] }, { passed: true }, { on: [GREEN] }]} />,
  },
  {
    title: 'النجمة أمان',
    words: 'وحتى قطعتين من لون واحد سوا ما حدا بياكلهن',
    picture: <Way panes={[{ star: true, on: [RED] }, {}, { on: [RED, RED] }]} />,
  },
  {
    title: 'الأربعة عالنص',
    words: 'بعد دورة كاملة، وبالعدد تمام. ويلي بيوصّلهن أول بيربح',
    picture: <Way panes={[{ colour: RED }, { colour: RED }, { colour: RED, on: [RED, RED] }]} />,
  },
];
