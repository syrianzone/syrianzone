import React from 'react';
import { SUITS } from '@/Domain/games/cards';
import SuitMark from '@/Domain/games/SuitMark';
import { TARGET_41 } from '../../_lib/tarneeb41';
import { Tapped, type GuideStep } from '../start/GuideSteps';
import BidRing from './BidRing';
import Face from './Face';
import { TrumpDisc } from './FlipCard';
import { Chip, Lying, PlayIt } from './guideArt';
import './bids.css';

const CUT: GuideStep = {
  title: 'الطرنيب بيقطع',
  words: 'لازم نفس اللون. ما معكن منو؟ أصغر طرنيب بياكل الآس',
  picture: (
    <>
      <Lying ids={['S13', 'S1']} />
      <PlayIt id="D2" />
    </>
  ),
};

export const STEPS_41: readonly GuideStep[] = [
  {
    title: 'الورقة المكشوفة',
    words: 'كبة؟ الطرنيب ديناري، والعكس. والبستوني والسباتي متلهن',
    picture: (
      <>
        <Lying ids={['H7']} />
        <TrumpDisc suit="D" className="sz-how__trump" />
      </>
    ),
  },
  {
    title: 'كم أكلة إلكن؟',
    words: 'كل واحد بيقول رقمو مرة وحدة. ومن 5 وطالع بينحسب مرتين',
    picture: (
      <span className="sz-how__stack">
        <span className="sz-how__chips">
          <Chip>3</Chip>
          <Chip>4</Chip>
        </span>
        <span className="sz-how__chips">
          <Chip lit>5</Chip>
          <Chip lit>6</Chip>
          <Chip lit>×2</Chip>
        </span>
      </span>
    ),
  },
  CUT,
  {
    title: 'كمّلوا رقمكن',
    words: `يلي بيوصل لرقمو بيربحو، ويلي بيقصّر بيخسرو. واللعبة لـ ${TARGET_41}، والشريك فوق الصفر`,
    picture: (
      <>
        <span className="sz-how__face">
          <span className="sz-tbl__avatar">
            <Face seat={2} mood="happy" still />
          </span>
          <BidRing bid={5} taken={3} />
        </span>
        <span className="sz-how__score">3/5</span>
      </>
    ),
  },
];

export const AUCTION_STEPS: readonly GuideStep[] = [
  {
    title: 'المزايدة من 7',
    words: 'قدّيش بتاكلوا إنتو وشريككن؟ الرقم الأعلى بيربح، والباس مسموح',
    picture: (
      <span className="sz-how__chips">
        <Chip>7</Chip>
        <Chip>8</Chip>
        <Chip lit>9</Chip>
      </span>
    ),
  },
  {
    title: 'الطرنيب عند يلي ربح',
    words: 'بيختارو من ورقو، وبيبدا اللعب',
    picture: (
      <Tapped>
        <span className="sz-how__chips">
          {SUITS.map((suit) => (
            <Chip key={suit} lit={suit === 'D'}>
              <SuitMark suit={suit} />
            </Chip>
          ))}
        </span>
      </Tapped>
    ),
  },
  CUT,
  {
    title: `أول فريق بيوصل لـ ${TARGET_41}`,
    words: 'الطلب إذا نجح بتنحسب أكلاتو، وإذا قصّر بينخصم',
    picture: (
      <>
        <span className="sz-how__face">
          <span className="sz-tbl__avatar">
            <Face seat={2} mood="happy" still />
          </span>
        </span>
        <span className="sz-how__score">{TARGET_41}</span>
      </>
    ),
  },
];
