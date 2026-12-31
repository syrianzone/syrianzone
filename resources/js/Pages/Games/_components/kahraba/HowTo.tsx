import React from 'react';
import { Finger } from '../microbus/Things';
import { Art } from './Art';
import { Breaker, Meter } from './Panel';
import { Bulb, Candle } from './walls';
import '../start/steps.css';
import './how-to.css';

/** Touch this. */
const Tapped = ({ children }: { children: React.ReactNode }): React.ReactElement => (
  <span className="sz-kah-how__tapped">
    {children}
    <span className="sz-kah-how__finger">
      <Finger />
    </span>
  </span>
);

const STEPS: readonly { title: string; words: string; picture: React.ReactNode }[] = [
  {
    title: 'إجت الكهربا!',
    words: 'لمسة عالغسالة بتشغّلها، ولمسة بتطفّيها. بدنا نخلّص شغلات الليلة قبل ما يغيب القمر',
    picture: (
      <span className="sz-kah__lit sz-kah-how__pair">
        <Tapped>
          <Art id="washer" />
        </Tapped>
        <Art id="kettle" />
      </span>
    ),
  },
  {
    title: 'القاطع بيحمل 10 أمبير',
    words: 'إذا زادوا بينزل، ولمسة عليه بترفعو',
    picture: (
      <>
        <Meter amps={12} live />
        <Tapped>
          <Breaker />
        </Tapped>
      </>
    ),
  },
  {
    title: 'اللمبة عم ترجف؟',
    words: 'يعني رح تقطع. اللي بالأسانسير بيعلق، وبدّو شدّ حبل',
    picture: (
      <>
        <span className="sz-kah-how__lamp sz-kah__night--trembles">
          <Bulb />
        </span>
        <span className="sz-kah-how__stuck">
          <Art id="lift" />
        </span>
      </>
    ),
  },
  {
    title: 'عين عالمكوى والتلفزيون',
    words: 'المكوى بتنشال بس تخلص. وإذا قوي الضو كتير، شيلوا التلفزيون والبراد',
    picture: (
      <span className="sz-kah__lit sz-kah-how__pair">
        <span className="sz-kah__thing--over">
          <Art id="iron" />
        </span>
        <Art id="tv" />
      </span>
    ),
  },
  {
    title: '3 شمعات',
    words: 'كل ليلة ما بتكمل، وكل شي بيحترق، بيطفّي شمعة',
    picture: (
      <>
        <Candle />
        <Candle />
        <Candle out />
      </>
    ),
  },
];

/** How to play, in five pictures: before the first night and in the rules. */
export function HowTo(): React.ReactElement {
  return (
    <ol className="sz-kah-how sz-steps">
      {STEPS.map(({ title, words, picture }) => (
        <li key={title}>
          <div className="sz-kah-how__picture" aria-hidden="true">
            {picture}
          </div>
          <p>
            <b>{title}</b>
            {words}
          </p>
        </li>
      ))}
    </ol>
  );
}
