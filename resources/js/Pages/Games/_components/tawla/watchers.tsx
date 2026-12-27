import React from 'react';
import { NAVY, NEAR, type Look } from '../table/looks';

// The two who watch every match and know better, drawn in the hand of the players on the same head.

const TARBOOSH = 'M338 386c6-104 24-190 48-262 90-34 250-40 346-16 32 78 58 170 66 268-120-44-330-50-460 10z';
export const CURLED =
  'M570 684c-36-30-88-26-118 4-28 28-66 34-104 10 8 52 62 82 114 66 44-14 80-28 108-28s66 12 106 26c50 16 98-12 108-62-34 24-70 20-98-6-32-32-80-38-116-10z';
const SIDES = 'M306 462c-14 46-6 116 12 158 22-6 38-16 52-32-12-38-6-88 4-132zM862 456c8 50 4 108-12 146-14-6-24-14-30-26 4-42 0-78-8-114z';
export const CAP = 'M276 452c-22-150 90-290 300-296 210-4 332 116 314 282-60-30-110-44-170-52-130-16-300-4-444 66z';
export const PEAK = 'M262 470c100-90 260-126 420-110 100 10 190 44 232 98-50 8-90 6-130-6-150-42-330-36-470 40-26 8-48 0-52-22z';
const STUBBLE = 'M352 640c26 84 110 128 214 128 106 0 194-46 222-134 10 90-60 158-222 160-158 0-226-66-214-154z';
const BRUSH = 'M476 700c18-50 70-62 98-34 30-28 84-18 104 30-28 14-70 14-104 6-34 10-72 10-98-2z';

const Line = ({ d, width = 13, colour = NAVY }: { d: string; width?: number; colour?: string }): React.ReactElement => (
  <path fill="none" stroke={colour} strokeWidth={width} d={d} />
);

/** أبو صطيف: the tarboosh, the curled moustache, and forty years at the same table. */
const SATTIF: Look = {
  back: '#f2d9b0',
  view: NEAR,
  skin: '#e9b48b',
  shade: '#d99e73',
  clothes: '#6b1f33',
  iris: ['#3b2a1d', '#6e4c33'],
  edge: [TARBOOSH],
  dress: (
    <>
      <path fill="#f6efe0" d="M440 772l100 330 92-330z" />
      <path fill="none" stroke="#c4a35a" strokeWidth="16" d="M430 780c40 130 76 250 100 400M650 780c-38 130-76 250-100 400" />
      <Line colour="#8f3348" width={12} d="M300 860c10 110 16 230 14 360M390 830c14 130 24 260 26 390M700 830c-14 130-24 260-26 390M800 860c-10 110-16 230-14 360" />
    </>
  ),
  over: (
    <>
      <path fill="#f4f1ea" stroke={NAVY} strokeWidth="7" d={SIDES} />
      <path fill="#a51d2d" stroke={NAVY} strokeWidth="9" d={TARBOOSH} />
      <path fill="#7f1422" d="M338 386c130-60 340-54 460-10l-6-52c-130-34-320-36-446 14z" />
      <Line colour="#c84a56" width={14} d="M418 160c-14 40-24 84-30 130" />
      <Line colour="#17121c" width={14} d="M560 104c70-30 170-20 214 40 22 50 26 110 20 170" />
      <path fill="#17121c" d="M776 300h40l14 104h-66z" />
      <path fill="#f8f6f0" stroke={NAVY} strokeWidth="8" d={CURLED} />
      <Line width={8} colour="#b9774c" d="M470 420c56-14 140-16 206-4M404 648c-12 10-16 22-12 38M806 640c10 12 12 24 6 38" />
    </>
  ),
};

/** أبو حمدو: a flat cap, thick glasses, and nothing gets past him. */
const HAMDO: Look = {
  back: '#cfe0dc',
  view: NEAR,
  skin: '#dda67b',
  shade: '#c99066',
  clothes: '#3f6b63',
  iris: ['#46545f', '#7d909c'],
  edge: [CAP, PEAK],
  dress: (
    <>
      <path fill="#efe7d6" d="M446 774l96 150 88-150z" />
      <path fill="#d7b25c" d="M520 860h44l16 240h-76z" />
      <Line colour="#2c4f49" width={14} d="M410 790c40 110 80 220 100 400M668 790c-40 110-76 220-94 400" />
    </>
  ),
  marks: <path fill="#6f6a68" opacity=".32" d={STUBBLE} />,
  over: (
    <>
      <path fill="#d9d5cd" stroke={NAVY} strokeWidth="7" d={SIDES} />
      <path fill="#7a7468" stroke={NAVY} strokeWidth="9" d={CAP} />
      <Line colour="#5f594f" width={9} d="M392 250c-30 50-44 100-46 150M520 178c-30 70-40 130-42 190M660 172c30 60 44 120 48 196M786 230c26 50 42 100 50 160" />
      <path fill="#635d53" stroke={NAVY} strokeWidth="9" d={PEAK} />
      <g stroke="#2a2320" strokeWidth="19" fill="#dff1f5" fillOpacity=".28">
        <rect x="394" y="528" width="180" height="140" rx="52" />
        <rect x="650" y="526" width="162" height="136" rx="50" />
        <path fill="none" d="M574 584c24-16 52-16 76 0M394 580l-70-20M812 576l42-16" />
      </g>
      <path fill="#a49d94" stroke={NAVY} strokeWidth="7" d={BRUSH} />
    </>
  ),
};

/** In the order they sit. */
export const WATCHER_LOOKS: readonly [Look, Look] = [SATTIF, HAMDO];
