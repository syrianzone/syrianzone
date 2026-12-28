import React from 'react';

// The four faces, drawn in one hand: a thick dark line around each, as on a
// sticker, and large eyes. All in the same 1072 units, on the head that
// `Face.tsx` draws.

export const NAVY = '#1b1035';
export const SEAM = '#4a2a62';

export interface Look {
  back: string;
  /** Where he stands in the picture. */
  view: string;
  skin: string;
  /** The skin under the hair, where no light falls. */
  shade: string;
  clothes: string;
  /** Each eye above and below. */
  iris: [string, string];
  /** What stands out past the head, for the line around him. */
  edge: string[];
  /** Hair that falls behind the head. */
  behind?: React.ReactNode;
  /** His clothes, over the body. */
  dress: React.ReactNode;
  /** On his skin. */
  marks?: React.ReactNode;
  /** Hair, a cap or glasses. */
  over: React.ReactNode;
  /** A cap hides his brows, and he takes nothing lightly. */
  stern?: boolean;
}

export const NEAR = 'translate(.35 1.1) scale(.0427)';
/** His ears need the room. */
const WHOLE = 'translate(4.42 3.42) scale(.03654)';

// ---- Karam: a red cap worn backwards ---------------------------------------
const CAP = 'M298 470c-14-170 92-288 284-290 196-2 300 122 288 292-104-44-456-50-572-2z';
const K_SIDE_L = 'M300 466c-10 40-4 80 12 116 20-4 38-14 54-30-4-36 2-70 14-100z';
const K_SIDE_R = 'M868 468c4 36 0 70-14 104-12-6-20-14-26-26 2-30 0-60-8-88z';

// ---- Hadi: hair up on top, short at the sides, and glasses ------------------
export const QUIFF = 'M326 440c-50-88-18-206 96-250 60-62 246-78 352-6 104 22 136 142 88 262-8 16-20 28-34 34-6-46-28-84-68-106-66 26-136 22-196 0-66 24-124 24-156 58-14 34-22 72-28 112-28-22-46-62-54-104z';
const H_SIDE_L = 'M326 440c-16 44-18 90-6 138 24-4 44-14 60-34 6-40 14-78 28-112z';
const H_SIDE_R = 'M862 446c6 40 0 88-10 126-14-8-22-20-26-34 2-20 2-40 2-58z';

// ---- Makdous: a cap with a cat's ears, and an aubergine held close ----------
const EAR_L = 'M192 198c-16 4-24 14-22 34 8 92 38 180 98 236l70-28c56-46 88-102 82-152-14-34-94-60-160-72-28-6-50-10-68-18z';
const EAR_R = 'M636 228c32-50 84-80 134-80 18 4 16 30 12 58-4 44-2 84-4 124l-60 6z';
const CROWN = 'M276 470c62-36 112-88 136-160 4-24 0-46-12-62 70-32 144-36 216-22 106 18 176 78 206 182l30 40-250 10-77 12c-80-14-166-10-249 0z';
const BRIM = 'M526 470c-34-16-60-34-86-50 110-26 230-32 350-18 50 6 92 24 102 50 0 12-4 22-12 30-100-36-254-46-354-12z';
const M_HAIR_L =
  'M262 476l156-14c-2 28 6 50 22 66-16 2-32-4-42-16 2 18 10 34 22 44-20-4-36-12-46-24-8 24-4 54 16 78-18-2-30-10-38-20 2 16 8 28 16 38-28-12-40-28-50-44-32-10-64-4-78 26-4 14-8 28-12 36-16-4-24-14-20-28 2-16 12-26 26-34-12-8-20-16-24-24 14-6 24-12 30-22-8-10-12-18-16-28 16-10 28-20 38-34z';
const M_HAIR_M = 'M568 466c52-22 112-20 144-10 14 34 4 68-22 84 6-14 6-28 4-40-10 30-34 50-64 52 10-12 16-22 16-32-20 4-40-4-48-20 0 14 4 26 8 34-22-18-36-40-38-68z';
const M_HAIR_R = 'M754 452c46 2 90 12 126 28-4 30-10 50-18 68-12-8-18-18-20-26 0 14 4 28 8 42-26-4-50-20-60-36-16 6-40 2-52-16 16 0 28-6 30-18-8-14-13-28-14-42z';

// ---- Nour: short dark hair, a few days' beard, an open collar ---------------
const CROP = 'M320 582c-44-108-40-232 30-306 14-30 50-56 84-62 40-34 110-46 160-30 60-12 130 10 160 50 74 34 126 114 120 212-2 48-10 88-24 126-14-10-22-28-24-50-2-36-14-66-38-90c-40-18-84-26-128-26-8 12-20 20-36 22 4-8 6-14 6-20-32 0-62 4-88 10-8 10-20 16-36 18 4-6 6-10 6-14-18 2-36 6-54 10-34 26-52 64-60 114-20 22-44 34-78 36z';

const sleeves = <path fill="none" d="M438 884c-10 52-12 118-6 190M668 884c10 40 14 110 8 190" />;

/** Karam, Hadi, Makdous and Nour, in the order of `castName`. The last three are drawn after their own profile pictures. */
export const LOOKS: Look[] = [
  {
    back: '#f6c3ab',
    view: NEAR,
    skin: '#eab98f',
    shade: '#d99f73',
    clothes: '#3f527c',
    iris: ['#4c3425', '#7c573b'],
    edge: [CAP, K_SIDE_L, K_SIDE_R],
    dress: (
      <>
        {sleeves}
        <path fill="#52689a" d="M374 748c-6 46 4 76 26 96 90 22 206 10 256-54l-40-24z" />
        <path fill="none" stroke="#f1e6d4" d="M500 862v70M580 858v62" />
      </>
    ),
    over: (
      <>
        <path fill="#33231d" d={`${K_SIDE_L}${K_SIDE_R}`} />
        <path fill="#dd4a31" d={CAP} />
        <path fill="#33231d" d="M478 440c4-84 48-124 106-124s104 42 108 126c-60-8-154-8-214-2z" />
        <path fill="none" stroke="#b33722" strokeWidth="26" d="M312 462c120-40 424-36 546 2" />
        <path fill="none" stroke="#b33722" strokeWidth="7" d="M584 192v112M420 240c-40 50-62 112-66 178M752 238c42 48 66 112 70 180" />
        <path fill="none" stroke="#f08a72" strokeWidth="12" d="M452 236c34-18 66-24 98-26" />
      </>
    ),
  },
  {
    back: '#bfe3b6',
    view: NEAR,
    skin: '#f4c9a6',
    shade: '#ecba94',
    clothes: '#23853f',
    iris: ['#54392a', '#8a6143'],
    edge: [QUIFF, H_SIDE_L, H_SIDE_R],
    dress: (
      <>
        {sleeves}
        <path fill="#1a6a31" d="M424 786c40 90 180 92 232 8l-26-18c-60 24-130 28-206 10z" />
        <path fill="#f4c9a6" d="M452 780c40 48 128 50 170 2z" />
      </>
    ),
    over: (
      <>
        <path fill="#6a4e3e" d={`${H_SIDE_L}${H_SIDE_R}`} />
        <path fill="#3a281f" d={QUIFF} />
        <path fill="none" stroke="#6f513d" strokeWidth="13" d="M428 282c74-76 212-96 312-46M500 330c60-48 152-60 226-26" />
        <g stroke={NAVY} strokeWidth="17">
          <path fill="none" d="M392 582l-62-14M572 592c26-24 62-24 88 0M812 584l26-8" />
          <path fill="#fff" fillOpacity=".07" d="M444 530h76c34 0 52 20 52 56v26c0 38-22 60-58 60h-62c-38 0-60-22-60-60v-30c0-34 20-52 52-52zM708 532h60c30 0 44 18 44 50v26c0 36-18 56-50 56h-52c-34 0-50-20-50-56v-26c0-34 18-50 48-50z" />
        </g>
      </>
    ),
  },
  {
    back: '#fdf0ba',
    view: WHOLE,
    skin: '#fef5e9',
    shade: '#fbd9d3',
    clothes: '#5c5b61',
    iris: ['#ee7443', '#f79d74'],
    edge: [EAR_L, EAR_R, CROWN, BRIM, M_HAIR_L, M_HAIR_R],
    stern: true,
    dress: (
      <>
        <path fill="#8059a8" d="M404 992c90 38 210 38 312-6l-12 80H406z" />
        <path fill="#8059a8" d="M374 748c-6 46 4 76 26 96 90 22 206 10 256-54l-40-24z" />
        <path fill="none" stroke="#a9a7ae" strokeWidth="7" d="M414 930l22-20 24 28 22 46M432 868l-12 32M462 876l-10 28" />
        <path fill="#7a4d9e" d="M578 862c30 22 60 22 90 20 34 2 54 24 52 52-4 34-52 52-100 42-40-10-52-46-36-86-4-10-8-18-6-28z" />
        <path fill="#7fbb74" d="M496 838c18 12 34-4 50 4 14 6 26 8 36 16-14 8-30 24-56 16-6-12-24-18-30-36z" />
        <path fill="#fef5e9" d="M524 936c0-28 14-44 32-42s28 22 26 46-16 38-32 36-26-18-26-40zM722 892c16-2 26 12 24 32s-14 32-24 26c6-20 6-38 0-58z" />
        <path fill="#b394d2" stroke="none" d="M654 902c10-10 32-10 38 2-8 10-30 10-38-2z" />
      </>
    ),
    marks: (
      <>
        <path fill="#a4a2a9" d="M246 592c20-16 50-18 68-4-8 24-26 36-36 62-18 2-32-8-34-24z" />
        <path fill="none" stroke="#fef5e9" strokeWidth="7" d="M258 604l28 10 16-14M286 614l-10 28" />
        <path
          fill="none"
          stroke="#a19aa8"
          strokeWidth="7"
          d="M462 646l-10 42M482 654l-9 38-32 16c-16 16-20 30-22 44M728 646l5 44 16 5 30 34M750 644l2 44M430 504l38-4 14 36M756 494l-20 10-8 40"
        />
      </>
    ),
    over: (
      <>
        <g fill="#8059a8" stroke={SEAM} strokeWidth="9">
          <path d={`${M_HAIR_L}${M_HAIR_M}${M_HAIR_R}`} />
          <path d={EAR_R} />
          <path fill="#5c5b61" d={CROWN} />
          <path d={EAR_L} />
        </g>
        <path fill="#b394d2" d="M268 512c12-16 38-18 46-6-10 14-34 16-46 6zM326 498c8-8 22-8 26 0-6 8-20 8-26 0zM660 492c12-14 28-12 30 0-8 10-22 10-30 0zM808 494c12-8 28-4 32 6-12 6-26 4-32-6z" />
        <path fill="#cfbce4" d="M200 240c54 0 112 22 152 60-22 30-30 66-30 102-28 28-56 30-78 18-26-48-44-118-44-180zM694 242c14-26 34-48 60-62 4 42 12 82 14 122-24-26-48-46-74-60z" />
        <path fill="#8059a8" d="M352 300c-22 30-30 66-30 102-8 2-12-10-10-24 2-12 4-20 8-28-14-4-20-14-12-26-10-8-8-20 4-24-6-10 0-22 12-22z" />
        <path fill="none" stroke="#46454b" strokeWidth="6" d="M638 250c16 40 22 90 24 138" />
        <path fill="none" stroke="#8f8e96" strokeWidth="11" d="M712 272c44 30 74 70 88 118" />
        <path fill="#454449" stroke={SEAM} strokeWidth="9" d={BRIM} />
        <path fill="#8f8e96" d="M450 420c54-16 112-20 176-18-36 10-66 22-104 40-26-6-50-12-72-22z" />
      </>
    ),
  },
  {
    back: '#cfe0f0',
    view: NEAR,
    skin: '#e9b88f',
    shade: '#d79c70',
    clothes: '#4f80bd',
    iris: ['#38261d', '#68462f'],
    edge: [CROP],
    dress: (
      <>
        {sleeves}
        <path fill="#e9b88f" d="M456 776l84 108 76-106z" />
        <path fill="#3b649b" d="M452 768c-22 20-32 48-30 82l54 36 62 0zM622 768c24 18 36 42 38 74l-46 42-74 0z" />
      </>
    ),
    marks: <path fill="#2a1c18" opacity=".32" d="M346 622c24 44 72 66 122 62 34-24 72-32 142-32 58 0 92 10 118 30 42 0 78-22 104-62-32 114-118 166-236 166-116 0-216-42-250-164z" />,
    over: (
      <>
        <path fill="#241a1b" d={CROP} />
        <path fill="none" stroke="#54413c" strokeWidth="13" d="M420 296c68-56 180-74 280-46M388 366c8-18 18-32 30-44" />
      </>
    ),
  },
];
