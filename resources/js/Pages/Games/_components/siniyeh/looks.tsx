import React from 'react';
import type { CustomerId } from '../../_lib/siniyeh/words';
import { NEIGHBOUR_LOOKS } from '../kahraba/neighbours';
import { GREY_TEMPLES, Line, RIDER_LOOKS, Scarf } from '../microbus/riders';
import { NAVY, QUIFF, type Look } from '../table/looks';
import { CAP, CURLED } from '../tawla/watchers';

// Whoever comes to the shop: the men are the neighbours of the house, in what they
// wear at home, and the women are drawn on the same head, as different as in any street.

const [, , , GRANDMOTHER, WOMAN, YOUNG, GREY, , BOY, GIRL] = RIDER_LOOKS;

const Lashes = (): React.ReactElement => <Line d="M392 566l-26-14M388 590l-28-2M826 556l22-12M830 578l22-4" />;
const Earrings = ({ colour }: { colour: string }): React.ReactElement => (
  <g fill={colour} stroke={NAVY} strokeWidth="9">
    <circle cx="296" cy="724" r="26" />
    <circle cx="892" cy="716" r="24" />
  </g>
);

/** Long, and parted in the middle. */
const LONG = 'M590 150C330 140 232 330 232 560c0 190-26 330-66 470 90 60 190 60 270 20h330c80 40 170 40 250-20-40-140-60-290-60-470 0-240-112-416-366-410z';
const PARTED = 'M590 172c-196-10-318 122-312 336 2 60 10 96 22 122 34-172 122-306 294-388 160 74 262 212 292 384 14-36 20-80 20-130 0-200-120-330-316-324z';
/** To the chin, with a fringe to one side. */
const BOB = 'M586 150c-252 0-352 170-348 400 2 120 10 214 40 284 90 40 140 30 170-10h290c40 44 100 50 170 10 26-90 34-174 34-284 0-240-120-400-356-400z';
const SWEPT = 'M330 520C300 330 400 176 600 176c200 0 316 120 292 366-30-70-80-150-150-196-90 60-240 90-330 60-40 30-66 66-82 114z';

const woman = (look: Partial<Look> & Pick<Look, 'clothes' | 'edge' | 'over'>): Look => ({ ...WOMAN, ...look });

/** The cloth of the Euphrates, bound over the scarf. */
const BAND = 'M250 500c-4-210 130-338 338-338s336 124 332 330c-34-18-52-52-74-88-60-84-146-122-258-122-116 0-206 42-266 130-20 36-40 66-72 88z';
const COINS = [[300, 400], [356, 312], [440, 246], [540, 216], [644, 218], [742, 252], [822, 318], [874, 404]] as const;
const BEARD = 'M338 612c14 60 60 78 116 60 60-22 200-26 262-6 50 16 86-4 102-58 14 110-60 214-226 218-166 4-262-96-254-214zM500 716c40 30 130 30 172-2-36-22-134-22-172 2z';
const BRIM = 'M126 452c110-84 280-124 466-124s350 40 458 122c-70 52-250 78-458 78s-392-24-466-76z';

const FLOWERS = [[330, 700], [420, 270], [560, 236], [730, 264], [850, 440], [330, 480]] as const;

export const CUSTOMER_LOOKS: Readonly<Record<CustomerId, Look>> = {
  damascus: NEIGHBOUR_LOOKS.damascus,
  aleppo: NEIGHBOUR_LOOKS.aleppo,
  homs: NEIGHBOUR_LOOKS.homs,
  latakia: NEIGHBOUR_LOOKS.latakia,
  'deir-ezzor': NEIGHBOUR_LOOKS['deir-ezzor'],
  daraa: NEIGHBOUR_LOOKS.daraa,
  boy: BOY,
  grandmother: GRANDMOTHER,
  girl: GIRL,
  mother: woman({
    clothes: '#5b4a9c',
    over: (
      <>
        <Scarf colour="#d9436f" fold="#9d2450" />
        <Lashes />
      </>
    ),
    edge: WOMAN.edge,
  }),
  hama: woman({
    clothes: '#c4493d',
    skin: '#eec19b',
    edge: WOMAN.edge,
    over: (
      <>
        <Scarf colour="#f3b63a" fold="#c4831c" />
        <Lashes />
        <g fill="#fff3d0">
          {FLOWERS.map(([x, y]) => (
            <circle key={x + y} cx={x} cy={y} r="17" />
          ))}
        </g>
      </>
    ),
  }),
  idlib: woman({
    clothes: '#f1e3c6',
    skin: '#e3ac83',
    shade: '#cf9468',
    iris: ['#38261d', '#68462f'],
    edge: WOMAN.edge,
    over: (
      <>
        <Scarf colour="#4d8a45" fold="#2f6130" />
        <Lashes />
      </>
    ),
  }),
  hasakah: woman({
    clothes: '#c92f4e',
    skin: '#e6b488',
    shade: '#d29b6e',
    iris: ['#2f2018', '#6a4630'],
    edge: [LONG],
    behind: <path fill="#2a1a1c" d={LONG} />,
    dress: <path fill="#e6b488" d="M452 780c40 48 128 50 170 2z" />,
    over: (
      <>
        <path fill="#2a1a1c" d={PARTED} />
        <Line colour="#6b4650" d="M420 330c30-50 70-80 120-96M676 240c56 22 98 56 126 100" />
        <Lashes />
        <Earrings colour="#ffc83d" />
      </>
    ),
  }),
  raqqa: woman({
    clothes: '#6b2f6e',
    skin: '#d9a077',
    shade: '#c58a60',
    iris: ['#2f2018', '#6a4630'],
    edge: WOMAN.edge,
    over: (
      <>
        <Scarf colour="#33283f" fold="#5d4a70" />
        <path fill="#c1283f" stroke={NAVY} strokeWidth="9" d={BAND} />
        <g fill="#ffc83d">
          {COINS.map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r="19" />
          ))}
        </g>
        <Lashes />
      </>
    ),
  }),
  tartus: {
    ...YOUNG,
    skin: '#e9b48a',
    shade: '#d59c70',
    clothes: '#f07f3c',
    iris: ['#3a5a3a', '#6b9a5c'],
    edge: [QUIFF],
    over: (
      <>
        <path fill="#3b2418" stroke={NAVY} strokeWidth="7" d={BEARD} />
        <path fill="#3b2418" d={QUIFF} />
        <Line colour="#6e4a32" d="M430 262c60-36 160-46 250-20" />
      </>
    ),
  },
  quneitra: woman({
    clothes: '#2e8b62',
    skin: '#efc39c',
    shade: '#dba87f',
    iris: ['#38261d', '#7a5236'],
    edge: [BOB, SWEPT],
    behind: <path fill="#1d1822" d={BOB} />,
    dress: (
      <>
        <path fill="#efc39c" d="M452 780c40 48 128 50 170 2z" />
        <Line colour="#ffd35c" width={16} d="M400 806c60 110 220 116 296-2" />
      </>
    ),
    over: (
      <>
        <path fill="#1d1822" d={SWEPT} />
        <Line colour="#f3b63a" width={34} d="M330 392c40-120 140-186 268-186 124 0 222 70 262 190" />
        <Lashes />
        <Earrings colour="#e2445c" />
      </>
    ),
  }),
  'rural-damascus': {
    ...GREY,
    skin: '#d99f74',
    shade: '#c58a60',
    clothes: '#b8453a',
    edge: [CAP, BRIM],
    dress: (
      <>
        <Line colour="#f1d9c8" width={12} d="M250 960h640M220 1100h700M200 1240h740M330 830v480M470 900v420M610 900v420M750 830v480" />
        <path fill="#f4efe2" d="M456 776l84 108 76-106z" />
      </>
    ),
    over: (
      <>
        <path fill="#f3f1ec" stroke={NAVY} strokeWidth="7" d={GREY_TEMPLES} />
        <path fill="#f3f1ec" stroke={NAVY} strokeWidth="7" d={CURLED} />
        <path fill="#ecc868" stroke={NAVY} strokeWidth="9" d={CAP} />
        <path fill="#f5d98a" stroke={NAVY} strokeWidth="9" d={BRIM} />
        <Line colour="#a8442f" width={30} d="M296 352c90-46 190-62 296-62s204 14 298 58" />
        <Line colour="#c79c3c" width={8} d="M210 446c120-52 240-74 382-74s270 22 380 72" />
      </>
    ),
  },
  suwayda: woman({
    clothes: '#2f7fb8',
    skin: '#f7d3b4',
    shade: '#e8bb98',
    iris: ['#3a5a3a', '#6b9a5c'],
    edge: [BOB, SWEPT],
    behind: <path fill="#8a3b1c" d={BOB} />,
    dress: <path fill="#f7d3b4" d="M452 780c40 48 128 50 170 2z" />,
    over: (
      <>
        <path fill="#8a3b1c" d={SWEPT} />
        <Line colour="#c46a3c" d="M430 300c60-60 180-80 280-50M770 290c40 40 66 90 78 140" />
        <Lashes />
        <g stroke={NAVY} strokeWidth="13" fill="#fff" fillOpacity=".16">
          <circle cx="486" cy="600" r="78" />
          <circle cx="730" cy="596" r="66" />
          <path fill="none" d="M564 590c20-14 80-14 100 0" />
        </g>
      </>
    ),
  }),
};
