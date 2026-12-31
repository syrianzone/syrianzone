import React from 'react';
import { LOOKS, NAVY, NEAR, QUIFF, type Look } from '../table/looks';

// Who rides the bus: the four players, and seven drawn in the same hand on the same head.

const SCARF =
  'M236 600c-26-250 110-440 350-440 236 0 366 180 336 430-10 110-50 190-96 250l84 640H280l66-636c-66-70-102-150-110-244zM352 560c-6-136 88-228 232-228 146 0 244 88 246 224 0 140-96 236-242 236-142 0-232-98-236-232z';
const PARTED = 'M318 486c-60-150 40-300 262-306 230-6 344 120 296 306-10 20-20 34-34 44-6-70-40-126-106-150-120 40-250 30-330-26-34 36-46 76-88 132z';
const MOUSTACHE = 'M486 700c26-44 84-50 124-20 40-30 98-24 126 18-20 34-80 44-126 18-44 28-102 20-124-16z';
export const GREY_TEMPLES = 'M300 466c-10 40-4 100 12 136 24-4 42-14 58-30-10-36-2-90 14-130zM868 468c4 46 0 90-14 124-14-6-22-14-28-26 2-40 0-70-8-108z';
export const GREY_MOUSTACHE = 'M470 702c26-52 96-56 140-22 44-34 112-28 140 18-20 46-90 56-140 24-48 34-118 26-140-20z';
/** The cloth from one hem over the head to the other, and back up along the face: open in front, so the neck and the collar show. */
const KEFFIYEH = 'M176 912C214 800 232 680 234 560c0-54 6-110 16-160 28-150 162-242 332-242s298 92 326 242c12 50 16 106 18 160 4 120 20 240 64 346';
const KEFFIYEH_FRONT = 'L786 1030c4-70-14-120-24-180 18-60 44-100 60-160 14-70 24-150 16-220-60-52-160-68-246-78-84 10-180 26-240 78-12 50-6 90-2 150 0 80 6 130 22 180 20 60 28 130 14 240z';
/** The crosses of its cloth that fall on it whole. */
const CROSSES = [
  [426, 358], [502, 358], [654, 358], [730, 358], [312, 420], [844, 420], [274, 482], [274, 606], [882, 606], [844, 668], [274, 730],
  [882, 730], [236, 792], [312, 792], [844, 792], [274, 854], [806, 854], [882, 854], [312, 916], [844, 916],
].map(([x, y]) => `M${x} ${y}l26 26m0-26l-26 26`).join('');
const CURLS = 'M300 470c-70 30-130 110-110 200-40 60-20 150 50 190 60 40 120 30 160-10l400-10c50 50 130 50 170-10 50-50 50-130 10-180 20-90-30-160-90-190z';
const FRINGE =
  'M306 520c-40-190 70-350 290-350 210 0 320 140 276 340-30-50-60-80-90-94 4 30 0 50-8 66-40-50-90-76-140-84 6 26 4 46-4 62-50-40-110-60-170-58-60 10-120 50-154 118z';

interface LineProps {
  d: string;
  width?: number;
  colour?: string;
}
export const Line = ({ d, width = 13, colour = NAVY }: LineProps): React.ReactElement => <path fill="none" stroke={colour} strokeWidth={width} d={d} />;

export function Scarf({ colour, fold }: { colour: string; fold: string }): React.ReactElement {
  return (
    <>
      <path fill={colour} fillRule="evenodd" d={SCARF} />
      <Line colour={fold} d="M300 420c40-110 140-190 280-196M352 800c60 60 150 90 250 84 90-6 160-40 210-90" />
      <Line colour={fold} width={11} d="M420 900c-30 50-50 110-56 180M640 890c40 50 60 110 66 180" />
    </>
  );
}

/** A man's cloth, with its crosses and its two black cords. */
export function Keffiyeh({ cloth, cross }: { cloth: string; cross: string }): React.ReactElement {
  return (
    <>
      <path fill={cloth} stroke={NAVY} strokeWidth="9" d={`${KEFFIYEH}${KEFFIYEH_FRONT}`} />
      <Line width={13} colour={cross} d={CROSSES} />
      <Line width={9} colour="#c9c0b2" d="M592 330v50" />
      <Line width={32} colour="#17121c" d="M286 356c66-92 172-130 296-130s234 38 300 126M282 402c68-90 176-126 300-126s238 36 306 122" />
    </>
  );
}

export const GirlsHair = (): React.ReactElement => (
  <>
    <path fill="#7a3f1f" d={FRINGE} />
    <Line colour="#a9653a" d="M400 300c60-60 200-80 300-30M470 250c60-30 130-36 190-20" />
  </>
);

const [KARAM, HADI, MAKDOUS, NOUR] = LOOKS;

const GRANDMOTHER: Look = {
  back: '#ffe0b8',
  view: NEAR,
  skin: '#f2c8a2',
  shade: '#e2b088',
  clothes: '#8a5a9e',
  iris: ['#4c3425', '#7c573b'],
  edge: [SCARF],
  dress: null,
  over: (
    <>
      <Scarf colour="#faf5ea" fold="#cfc4b0" />
      <g stroke={NAVY} strokeWidth="15" fill="#fff" fillOpacity=".12">
        <circle cx="486" cy="600" r="78" />
        <circle cx="730" cy="596" r="66" />
        <path fill="none" d="M564 590c20-14 80-14 100 0" />
      </g>
      <Line width={9} colour="#c98f6b" d="M430 716c14 14 16 26 10 40M770 706c-10 12-12 22-6 36" />
    </>
  ),
};

const WOMAN: Look = {
  back: '#c9ecec',
  view: NEAR,
  skin: '#f5cda9',
  shade: '#e6b68f',
  clothes: '#0e6f73',
  iris: ['#3c5a34', '#6b8f55'],
  edge: [SCARF],
  dress: null,
  over: (
    <>
      <Scarf colour="#17999b" fold="#0c6d70" />
      <Line d="M392 566l-26-14M388 590l-28-2M826 556l22-12" />
    </>
  ),
};

const MOUSTACHE_MAN: Look = {
  back: '#e3ddf4',
  view: NEAR,
  skin: '#e3ac83',
  shade: '#cf9468',
  clothes: '#6d7686',
  iris: ['#38261d', '#68462f'],
  edge: [PARTED],
  dress: <path fill="#fff" d="M456 776l84 108 76-106z" />,
  over: (
    <>
      <path fill="#231a1c" d={PARTED} />
      <Line colour="#5a4642" d="M430 250c70-40 180-46 270-14" />
      <path fill="#231a1c" stroke={NAVY} strokeWidth="7" d={MOUSTACHE} />
    </>
  ),
};

const GRANDFATHER: Look = {
  back: '#dfe8cf',
  view: NEAR,
  skin: '#efc09a',
  shade: '#e9b68e',
  clothes: '#8b7355',
  iris: ['#46545f', '#7d909c'],
  edge: [],
  dress: <path fill="#f4efe2" d="M456 776l84 108 76-106z" />,
  over: (
    <>
      <path fill="#f3f1ec" stroke={NAVY} strokeWidth="7" d={`${GREY_TEMPLES}${GREY_MOUSTACHE}`} />
      <Line width={8} colour="#c98f6b" d="M470 390c60-20 150-22 220-4M500 430c50-14 110-14 160-2" />
    </>
  ),
};

const VILLAGE_MAN: Look = {
  back: '#ffd9d2',
  view: NEAR,
  skin: '#c98d62',
  shade: '#b0764c',
  clothes: '#6d7a45',
  iris: ['#2f2018', '#5a3d28'],
  edge: [KEFFIYEH],
  behind: <path fill="#b8ad9b" d={KEFFIYEH} />,
  dress: <path fill="#fff" d="M456 776l84 108 76-106z" />,
  over: (
    <>
      <Keffiyeh cloth="#f7f4ee" cross="#c22f2f" />
      <path fill="#231a1c" stroke={NAVY} strokeWidth="7" d={MOUSTACHE} />
    </>
  ),
};

/** With headphones. */
const BOY: Look = {
  back: '#d6e6ff',
  view: NEAR,
  skin: '#f0c39d',
  shade: '#dea981',
  clothes: '#e8a21c',
  iris: ['#2c4a6e', '#5c86b5'],
  edge: [QUIFF],
  dress: <path fill="#c4850f" d="M424 786c40 90 180 92 232 8l-26-18c-60 24-130 28-206 10z" />,
  over: (
    <>
      <path fill="#8a5a34" d={QUIFF} />
      <Line width={40} colour="#2a2f45" d="M276 560c-30-260 110-400 310-400s320 140 294 390" />
      <g fill="#e2445c" stroke={NAVY} strokeWidth="9">
        <rect x="222" y="530" width="100" height="170" rx="46" />
        <rect x="820" y="520" width="86" height="160" rx="42" />
      </g>
    </>
  ),
};

const GIRL: Look = {
  back: '#fde2ef',
  view: NEAR,
  skin: '#f7d3b4',
  shade: '#e8bb98',
  clothes: '#d64a7b',
  iris: ['#5b3a1e', '#96663a'],
  edge: [CURLS, FRINGE],
  behind: <path fill="#7a3f1f" d={CURLS} />,
  dress: <path fill="#f7d3b4" d="M452 780c40 48 128 50 170 2z" />,
  over: (
    <>
      <GirlsHair />
      <circle cx="800" cy="330" r="42" fill="#ffc83d" stroke={NAVY} strokeWidth="9" />
    </>
  ),
};

/** In the order of `RIDERS`. */
export const RIDER_LOOKS: readonly Look[] = [HADI, MAKDOUS, NOUR, GRANDMOTHER, WOMAN, MOUSTACHE_MAN, GRANDFATHER, VILLAGE_MAN, BOY, GIRL, KARAM];
