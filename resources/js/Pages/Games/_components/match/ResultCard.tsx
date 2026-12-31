import React from 'react';
import BrandShareFrame, { MADAR_DISPLAY_FONT, MADAR_DISPLAY_WEIGHT, type ShareFrameFormat } from '@/Components/share/BrandShareFrame';
import { gameBySlug, gameEntryHref } from '@/Domain/games/games';
import type { WorldColours } from '../../_lib/worldColours';
import type { Mood } from '../table/Face';
import Face from '../table/Face';

export interface ResultSide {
  name: string;
  total: string;
  /** Computer players on this side, by seat. */
  faces: number[];
  /** The reader is on this side. */
  mine?: boolean;
  /** Won the match, when the highest total alone does not say so. */
  won?: boolean;
}

export interface GameResult {
  /** The game's slug in the registry. */
  slug: string;
  /** Which way of playing it, when it has a name of its own: «كومبلكس». */
  kind?: string;
  won: boolean;
  /** «غلبت هادي ونور!» */
  headline: string;
  sides: ResultSide[];
  /** «فوز 3 مرات ورا بعض» */
  streak: string | null;
  /** What the picture asks whoever gets it. */
  question: string;
  /** What the link needs to open the same game: `?today`. */
  query?: string;
}

interface ResultCardProps {
  result: GameResult;
  colours: WorldColours;
  /** The game's own drawing, large behind the result. */
  mark: React.ReactNode;
  /** What was made, over the numbers, in a game nobody else sat at. */
  scene?: (story: boolean) => React.ReactNode;
  format: ShareFrameFormat;
  cardRef: React.Ref<HTMLDivElement>;
}

/** A finished match as a picture to send: the table's colours, everyone who sat at it, and a dare. */
export default function ResultCard({ result, colours, mark, scene, format, cardRef }: ResultCardProps): React.ReactElement {
  const { slug, kind, won, headline, sides, streak, question, query = '' } = result;
  const game = gameBySlug(slug);
  const story = format === 'story';
  const pair = sides.length === 2;
  const face = story && pair ? 72 : 64;
  const number = pair ? 66 : 42;
  /** The drawing behind, centred on the result and running off the sides of a story. */
  const back = story ? 470 : 340;
  const best = Math.max(...sides.map(({ total }) => Number(total.replace('−', '-'))));
  const moodOf = (side: ResultSide): Mood => ((side.won ?? Number(side.total.replace('−', '-')) === best) ? 'happy' : 'sad');
  /** One number under a drawing: on a square there is one line for it and for what it beat. */
  const oneLine = scene !== undefined && sides.length === 1 && !story;
  const display = { fontFamily: MADAR_DISPLAY_FONT, fontWeight: MADAR_DISPLAY_WEIGHT } as const;
  const pill = streak && (
    <div style={{ padding: '4px 16px 6px', borderRadius: 999, backgroundColor: colours.lamp, color: colours.lampInk, fontSize: 18, fontWeight: 700 }}>{streak}</div>
  );

  return (
    <BrandShareFrame
      ref={cardRef}
      themeId="nili-night"
      moduleLabel={kind ? `${game.title} ${kind}` : game.title}
      shareUrl={`syrian.zone${gameEntryHref(game)}${query}`}
      question={question}
      format={format}
      fixedSquare
      colours={{
        ground: colours.ground,
        ink: colours.ink,
        muted: colours.soft,
        border: colours.raised,
        orbit: colours.ink,
        bowl: colours.soft,
        node: colours.lamp,
      }}
    >
      <div
        aria-hidden="true"
        style={{ position: 'absolute', left: '50%', top: story ? 105 : 58, width: back, height: back, marginLeft: -back / 2, color: colours.raised }}
      >
        {mark}
      </div>
      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: story ? 40 : 16, textAlign: 'center' }}>
        {scene?.(story)}
        <div style={{ ...display, fontSize: 56, lineHeight: '60px', color: won ? colours.lamp : colours.ink }}>{headline}</div>
        {!oneLine && pill}
        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'center', gap: pair ? 34 : 14 }}>
          {sides.map((side) => (
            <div key={side.name} style={{ display: 'flex', flexDirection: oneLine ? 'row' : 'column', alignItems: 'center', gap: oneLine ? 12 : 6 }}>
              <div style={{ display: 'flex' }}>
                {side.mine && !scene && (
                  <div
                    style={{
                      ...display,
                      width: face,
                      height: face,
                      borderRadius: face,
                      boxSizing: 'border-box',
                      padding: side.faces.length > 0 ? 0 : face * 0.22,
                      backgroundColor: colours.lamp,
                      color: colours.lampInk,
                      fontSize: face * 0.36,
                      lineHeight: `${face - 4}px`,
                    }}
                  >
                    {/* Alone on a side, the name under the circle already says it. */}
                    {side.faces.length > 0 ? 'أنا' : mark}
                  </div>
                )}
                {side.faces.map((seat, i) => (
                  <div key={seat} style={{ width: face, height: face, borderRadius: face, overflow: 'hidden', marginInlineStart: i > 0 || side.mine ? -10 : 0 }}>
                    <Face seat={seat} mood={moodOf(side)} still />
                  </div>
                ))}
              </div>
              {(oneLine && pill) || <div style={{ fontSize: 17, fontWeight: 700, color: colours.ink }}>{side.name}</div>}
              <div dir="ltr" style={{ ...display, fontSize: number, lineHeight: `${number}px`, color: side.mine ? colours.lamp : colours.ink }}>
                {side.total}
              </div>
            </div>
          ))}
        </div>
      </div>
    </BrandShareFrame>
  );
}
