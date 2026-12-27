import React from 'react';
import type { NeighbourId } from '../../_lib/kahraba/neighbours';
import { GREY_MOUSTACHE, GREY_TEMPLES, Keffiyeh, Line, MOUSTACHE, RIDER_LOOKS } from '../microbus/riders';
import { NAVY, type Look } from '../table/looks';
import { CAP, CURLED, PEAK } from '../tawla/watchers';

// The neighbours, as they come to the door at night: in pyjamas, or with a coat over them, on the heads of the other games.

const [, , , , , DARK_HAIRED, GREY, IN_CLOTH] = RIDER_LOOKS;

/** What everybody in Syria sleeps in. */
const Pyjama = ({ stripe, collar = '#f4efe2' }: { stripe: string; collar?: string }): React.ReactElement => (
  <>
    <path fill={collar} d="M456 776l84 108 76-106z" />
    <Line colour={stripe} width={26} d="M270 960v500M400 900v560M540 900v560M690 900v560M830 960v500" />
  </>
);

/** A coat open over a white shirt. */
const Coat = ({ edge }: { edge: string }): React.ReactElement => (
  <>
    <path fill="#f6f1e6" d="M440 772l100 420 92-420z" />
    <Line colour={edge} width={18} d="M432 780c30 150 66 280 96 420M646 780c-30 150-62 280-92 420" />
  </>
);

const WOOL = 'M284 470c-34-190 90-316 302-318 214-2 322 122 296 316-60-26-150-40-296-40-150 0-240 14-302 42z';
const WoolHat = ({ colour, fold }: { colour: string; fold: string }): React.ReactElement => (
  <>
    <circle cx="584" cy="134" r="52" fill="#fff" stroke={NAVY} strokeWidth="9" />
    <path fill={colour} stroke={NAVY} strokeWidth="9" d={WOOL} />
    <path fill={fold} stroke={NAVY} strokeWidth="9" d="M274 474c-4-40-2-70 6-98 90-40 200-52 306-52s210 12 296 50c8 30 8 62 4 96-60-28-150-42-300-42-154 0-248 14-312 46z" />
    <Line colour={NAVY} width={7} d="M380 350l-8 90M480 332l-4 88M586 326v88M690 332l6 88M790 350l10 88" />
  </>
);

const SeaCap = (): React.ReactElement => (
  <>
    <path fill="#22365f" stroke={NAVY} strokeWidth="9" d={CAP} />
    <path fill="#f1f4fa" d="M276 440c96-50 260-84 444-58 60 8 110 24 166 48l-4-62c-60-28-120-42-180-48-160-14-320 2-430 56z" />
    <path fill="#17121c" stroke={NAVY} strokeWidth="9" d={PEAK} />
    <g fill="none" stroke="#ffc93d" strokeWidth="14">
      <circle cx="590" cy="196" r="16" />
      <path d="M590 212v82M560 236h60M544 262c6 28 24 34 46 34s40-6 46-34" />
    </g>
  </>
);

const KNITTED = 'M314 432c-10-130 90-238 272-240 178-2 280 104 286 236-70-34-172-46-288-46-112 0-208 14-270 50z';

const Whiskers = ({ colour, d = GREY_MOUSTACHE }: { colour: string; d?: string }): React.ReactElement => <path fill={colour} stroke={NAVY} strokeWidth="7" d={d} />;

export const NEIGHBOUR_LOOKS: Readonly<Record<NeighbourId, Look>> = {
  damascus: { ...GREY, clothes: '#e9eef8', dress: <Pyjama stripe="#5f86c9" /> },
  aleppo: {
    ...DARK_HAIRED,
    clothes: '#f3dfe0',
    dress: <Pyjama stripe="#a8324a" />,
    over: (
      <>
        {DARK_HAIRED.over}
        <g stroke={NAVY} strokeWidth="15" fill="#fff" fillOpacity=".16">
          <circle cx="486" cy="600" r="78" />
          <circle cx="730" cy="596" r="66" />
          <path fill="none" d="M564 590c20-14 80-14 100 0" />
        </g>
      </>
    ),
  },
  // He says he is freezing.
  homs: {
    ...GREY,
    clothes: '#3d7f5f',
    edge: [WOOL],
    dress: <path fill="#e8483a" stroke={NAVY} strokeWidth="9" d="M330 780c130 70 310 70 430-10 40 40 40 90 10 120-140 80-330 80-450 8-30-40-24-90 10-118zM640 880l120-20 40 330-120 20z" />,
    over: (
      <>
        <Whiskers colour="#f3f1ec" />
        <WoolHat colour="#e8483a" fold="#ffd23e" />
      </>
    ),
  },
  hama: { ...DARK_HAIRED, skin: '#d99f74', shade: '#c58a60', clothes: '#fbf0d2', dress: <Pyjama stripe="#d08a1e" /> },
  idlib: {
    ...GREY,
    skin: '#e3ac83',
    shade: '#cf9468',
    clothes: '#5f7a3a',
    edge: [KNITTED],
    dress: <Coat edge="#43582a" />,
    over: (
      <>
        <path fill="#fbf7ec" stroke={NAVY} strokeWidth="9" d={KNITTED} />
        <Line colour="#cfc3a6" width={9} d="M340 372c70-40 160-52 246-52s180 14 254 52M376 296c60-26 130-36 210-36s150 10 214 38M470 222l-18 146M586 206v156M700 222l20 146" />
        <Whiskers colour="#5b4031" />
      </>
    ),
  },
  latakia: {
    ...GREY,
    skin: '#d99f74',
    shade: '#c58a60',
    clothes: '#f5f7fb',
    edge: [CAP, PEAK],
    dress: <Line colour="#2f5fae" width={34} d="M306 838c160 56 400 54 500-12M236 946c200 60 480 60 640-10M200 1056c220 60 500 60 700-10" />,
    over: (
      <>
        <SeaCap />
        <Whiskers colour="#f3f1ec" />
      </>
    ),
  },
  'deir-ezzor': {
    ...IN_CLOTH,
    clothes: '#8a6a45',
    dress: <Coat edge="#d9b45a" />,
    over: (
      <>
        {IN_CLOTH.over}
        <Whiskers colour="#231a1c" d={MOUSTACHE} />
      </>
    ),
  },
  qamishli: {
    ...DARK_HAIRED,
    skin: '#f0c39d',
    shade: '#dea981',
    clothes: '#f7f1e2',
    dress: (
      <>
        <path fill="#7a2f5e" d="M330 800c60 160 90 340 96 520H200c0-190 30-380 130-520zM740 800c-50 160-76 340-80 520h240c0-190-50-390-160-520z" />
        <Line colour="#ffc93d" width={13} d="M356 800c56 160 84 340 90 520M716 800c-48 160-72 340-76 520" />
      </>
    ),
  },
  daraa: {
    ...IN_CLOTH,
    skin: '#d99f74',
    shade: '#c58a60',
    clothes: '#3f4a63',
    dress: <Coat edge="#8f9bb8" />,
    over: (
      <>
        <Keffiyeh cloth="#fbfbfb" cross="#2a2a36" />
        <Whiskers colour="#f3f1ec" />
      </>
    ),
  },
  suwayda: {
    ...GREY,
    clothes: '#2f2b3f',
    dress: <Coat edge="#6a6385" />,
    over: (
      <>
        <path fill="#f4f1ea" stroke={NAVY} strokeWidth="7" d={GREY_TEMPLES} />
        <Whiskers colour="#f8f6f0" d={CURLED} />
      </>
    ),
  },
};
