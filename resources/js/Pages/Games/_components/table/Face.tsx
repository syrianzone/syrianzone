import React from 'react';
import { LOOKS, NAVY, SEAM, type Look } from './looks';

/** How a player takes what just happened. */
export type Mood = 'calm' | 'happy' | 'sad';
/** On the bus some lose their patience, and some fall asleep. */
export type AnyMood = Mood | 'angry' | 'sleep';

const HEAD = 'M322 470c10-104 110-170 264-170 130 0 230 70 276 168-6 70-16 130-34 184-34 82-122 134-232 134-114 0-196-34-238-92-28-60-38-140-36-224z';
const LOBE_L = 'M244 606c-14 56 12 110 76 124 32 6 52-14 58-42l-32-90c-36-24-82-24-102 8z';
const LOBE_R = 'M812 566c40 8 52 50 36 90-6 12-16 14-24 6z';
const BODY = 'M374 748c-6 46 4 76 26 96-16 64-10 142 6 222h298c8-54 44-92 44-134-10-42-48-92-92-142z';
/** Shoulders that go on past the picture, for who sits in a bus. */
const SHOULDERS = 'M374 748c-40 60-150 90-190 180-14 50-20 100-20 150v400h800v-400c0-60-6-110-24-160-44-80-150-110-204-170z';
const LIDS =
  'M396 588c34-42 104-56 162-40l-2 16c-50-10-104-2-130 24-2 8 0 16 4 22-14-4-26-12-34-22zM678 584c22-30 66-46 98-32 18 10 26 26 30 40l-10 16c-6-14-12-24-24-34-28-12-60-6-80 14z';

/** Level, up, or drawn together. */
const BROWS: Record<AnyMood, string> = {
  calm: 'M412 498c38-22 92-26 134-12M690 486c34-14 72-10 104 10',
  happy: 'M414 482c38-26 90-30 132-14M690 468c34-16 72-10 102 12',
  sad: 'M410 508c36-10 88-24 130-44M696 464c32 20 68 34 102 42',
  angry: 'M410 466c44 4 96 22 138 50M684 520c30-26 70-42 112-48',
  sleep: 'M412 498c38-22 92-26 134-12M690 486c34-14 72-10 104 10',
};

/** Two arches when laughing, and the other way round when asleep. */
const SHUT = {
  happy: 'M424 610c22-58 104-62 128-4M686 608c16-52 84-54 104-2',
  sleep: 'M424 590c22 40 104 44 128 4M686 590c16 36 84 36 104 2',
};

/** Open or shut; and when he loses, the lids come down and a tear with them. */
function Eyes({ mood, iris: [above, below] }: { mood: AnyMood; iris: Look['iris'] }): React.ReactElement {
  if (mood === 'happy' || mood === 'sleep') return <path fill="none" stroke={NAVY} strokeWidth="19" d={SHUT[mood]} />;
  if (mood === 'sad') {
    return (
      <>
        <path fill={above} d="M446 604h108c0 26-20 46-55 46s-53-20-53-46zM684 604h80c0 22-16 38-41 38s-39-16-39-38z" />
        <path fill="none" stroke={NAVY} strokeWidth="17" d="M404 616c36-20 100-26 154-14M680 602c42-10 90-4 122 16" />
      </>
    );
  }
  return (
    <>
      <path fill={above} d="M442 582c18-24 76-32 108-16 8 36-10 80-53 82-38-2-58-34-55-66zM682 592c12-28 58-36 80-20 6 34-12 64-40 66-26-2-42-22-40-46z" />
      <path fill={below} d="M446 606c24-16 80-16 105-4-8 28-26 45-54 46-28-2-46-20-51-42zM684 608c20-14 56-14 78-4-4 20-18 33-40 34-20-2-34-14-38-30z" />
      <path fill={NAVY} d={LIDS} />
      <path fill="#fff" d="M519 577a11 11 0 1 0 22 0 11 11 0 1 0-22 0zM738 577a9 9 0 1 0 18 0 9 9 0 1 0-18 0z" />
    </>
  );
}

function Mouth({ mood, stern }: { mood: AnyMood; stern?: boolean }): React.ReactElement {
  if (mood === 'happy') {
    return (
      <>
        <path fill="#a93a35" stroke={NAVY} strokeWidth="8" d="M556 686c36 12 78 12 114 0-2 46-26 70-56 70s-56-26-58-70z" />
        <path fill="#f2937e" d="M580 734c18-12 48-12 66 0-18 24-48 24-66 0z" />
      </>
    );
  }
  if (mood === 'sad') return <path fill="none" stroke="#b4553c" strokeWidth="13" d="M580 720c14-24 48-24 64 0" />;
  if (mood === 'angry') return <path fill="#7c2320" stroke={NAVY} strokeWidth="8" d="M560 734c20-46 88-50 112-6-34-8-76-6-112 6z" />;
  if (mood === 'sleep') return <path fill="#a93a35" stroke={NAVY} strokeWidth="8" d="M588 706c10-14 42-14 50 0 6 26-4 44-25 44s-31-18-25-44z" />;
  return stern ? (
    <path fill="#ec9273" d="M580 708c16-20 42-24 58-10l4 14c-20-6-42-6-62-4z" />
  ) : (
    <path fill="none" stroke="#a5493a" strokeWidth="13" d="M572 700c22 20 58 20 80-2" />
  );
}

interface PortraitProps {
  look: Look;
  mood: AnyMood;
  /** With `SHOULDERS`. */
  wide?: boolean;
}

export function Portrait({ look, mood, wide = false }: PortraitProps): React.ReactElement {
  const { skin, shade, clothes, iris, edge, behind, dress, marks, over, stern } = look;
  const body = wide ? SHOULDERS : BODY;
  return (
    <g transform={look.view} strokeLinejoin="round" strokeLinecap="round">
      <path fill={NAVY} stroke={NAVY} strokeWidth="46" d={[HEAD, LOBE_L, LOBE_R, body, ...edge].join('')} />
      {behind}
      <g stroke={SEAM} strokeWidth="9">
        <path fill={clothes} d={body} />
        {dress}
        <path fill={skin} d={`${LOBE_L}${LOBE_R}`} />
        <path fill={skin} d={HEAD} />
      </g>
      <path fill={shade} d="M327 470c10-100 110-165 259-165 127 0 225 68 271 163l-11 34c-70-34-160-34-248-4-60-24-110-18-160 14l-104 40z" />
      {marks}
      <path fill="none" stroke={NAVY} strokeWidth="9" d="M276 660c6-36 46-38 56-10 4 14 6 24 12 30M306 674c8-14 22-10 24 4" />
      <path fill={shade} d="M606 634c8-10 30-10 38 0-8 8-30 8-38 0z" />
      {mood === 'happy' && <path fill="#f58f80" opacity=".6" d="M390 664c0-34 84-34 84 0s-84 34-84 0zM742 658c0-30 72-30 72 0s-72 30-72 0z" />}
      {mood === 'angry' && <path fill="#e23b2e" opacity=".26" d={HEAD} />}
      <g className="sz-face__eyes">
        <Eyes mood={mood} iris={iris} />
      </g>
      {(!stern || mood === 'angry') && <path fill="none" stroke={NAVY} strokeWidth="19" d={BROWS[mood]} />}
      <Mouth mood={mood} stern={stern} />
      {over}
      {mood === 'sad' && <path fill="#7cc4ec" stroke="#3f8fc0" strokeWidth="5" d="M416 646c20 26 26 44 12 56s-36 2-34-20c2-12 12-22 22-36z" />}
    </g>
  );
}

interface FaceProps {
  seat: number;
  mood?: Mood;
  /** For a picture: nothing moves while it is taken. */
  still?: boolean;
}

/** A computer player's portrait. It changes with what happens to them at the table. */
export default function Face({ seat, mood = 'calm', still = false }: FaceProps): React.ReactElement {
  const look = LOOKS[seat];
  return (
    <svg viewBox="5 4 38 38" className={still ? 'sz-face' : `sz-face sz-face--${mood}`} aria-hidden="true">
      <rect width="48" height="48" fill={look.back} />
      <Portrait look={look} mood={mood} />
    </svg>
  );
}
