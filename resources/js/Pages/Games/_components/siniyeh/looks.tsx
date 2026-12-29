import React from 'react';
import type { CustomerId } from '../../_lib/siniyeh/words';
import { NEIGHBOUR_LOOKS } from '../kahraba/neighbours';
import { Line, RIDER_LOOKS, Scarf } from '../microbus/riders';
import { NAVY, type Look } from '../table/looks';

// Whoever comes to the shop: the men are the neighbours of the house, in what they
// wear at home, and the women are drawn on the same head, as different as in any street.

const [, , , GRANDMOTHER, WOMAN, , , , BOY, GIRL] = RIDER_LOOKS;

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
