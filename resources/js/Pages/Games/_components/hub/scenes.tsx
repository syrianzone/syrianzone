import React, { type CSSProperties } from 'react';
import PlayingCard from '@/Domain/games/PlayingCard';
import type { Card, Suit } from '@/Domain/games/cards';
import { Disc } from '../arbaa/Disc';
import ChessPiece from '../chess/ChessPiece';
import BarsisCloth from '../race/BarsisCloth';
import { CowrieBack, CowrieMouth } from '../race/Cowrie';
import LudoGlass from '../race/LudoGlass';
import RacePiece from '../race/RacePiece';
import { Street } from '../siniyeh/Street';
import { Sweet } from '../siniyeh/sweets';
import SoapPicture from '../soap/SoapPicture';
import OrangeTree from '../solitaire/OrangeTree';
import Face from '../table/Face';
import { ClosedBox, DieFace } from '../tawla/art';
import { Cafe } from '../tawla/Cafe';
import { Person } from '../tawla/People';
import { WATCHER_LOOKS } from '../tawla/watchers';

const LOOKS = [0, 1, 2, 3];

const card = (suit: Suit, rank: number): Card => ({ id: `${suit}${rank}`, suit, rank, faceUp: true });

/** Which one it is in its group, for `hub.css` to place it by. */
const nth = (i: number): CSSProperties => ({ '--i': i }) as CSSProperties;

/** Cards held as a hand is, open. The middle one is number 0. */
function Fan({ cards }: { cards: Card[] }): React.ReactElement {
  return (
    <span className="sz-hub__fan">
      {cards.map((one, i) => (
        <span key={one.id} style={nth(i - (cards.length - 1) / 2)}>
          <PlayingCard card={one} decorative large />
        </span>
      ))}
    </span>
  );
}

/** A tray that went well: two steps from 2048. */
const TRAY = [
  [2, 4, 2, 0],
  [8, 16, 64, 4],
  [128, 512, 32, 16],
  [2048, 1024, 256, 8],
].flatMap((row, r) => row.map((value, c) => ({ id: r * 4 + c, value, row: r, col: c, fresh: false, merged: false, moved: false, merges: 0 })).filter(({ value }) => value > 0));

/** The dark squares of half a chess board. */
const DARK = Array.from({ length: 16 }, (_, i) => `M${(i % 4) * 2 + (Math.floor(i / 4) % 2)} ${Math.floor(i / 4)}h1v1h-1z`).join('');

/** What stands in the window of every game: its own pieces, as they are in the game. */
export const SCENES = {
  tarneeb: (
    <>
      <span className="sz-hub__friends">
        {[1, 2, 3].map((seat) => (
          <span key={seat}>
            <Face seat={seat} mood={seat === 2 ? 'happy' : 'calm'} still />
          </span>
        ))}
      </span>
      <Fan cards={[card('S', 1), card('H', 11), card('H', 13), card('H', 1), card('C', 12)]} />
    </>
  ),
  trix: <Fan cards={[card('S', 12), card('H', 13), card('D', 12)]} />,
  barsis: (
    <>
      <span className="sz-hub__cloth">
        <BarsisCloth mine={0} played={LOOKS} />
      </span>
      <span className="sz-hub__shells">
        {LOOKS.map((i) => (
          <span key={i} style={nth(i)}>
            {i === 1 ? <CowrieBack /> : <CowrieMouth />}
          </span>
        ))}
      </span>
    </>
  ),
  tawla: (
    <>
      <Cafe />
      <span className="sz-hub__elders">
        {WATCHER_LOOKS.map((look, i) => (
          <span key={i}>
            <Person look={look} mood={i === 0 ? 'happy' : 'calm'} />
          </span>
        ))}
      </span>
      <span className="sz-hub__box">
        <ClosedBox />
      </span>
      <span className="sz-hub__bones">
        {[5, 6].map((value) => (
          <span key={value}>
            <DieFace value={value} />
          </span>
        ))}
      </span>
    </>
  ),
  ludo: (
    <>
      <span className="sz-hub__glass">
        <LudoGlass mine={0} played={LOOKS} lit={0} />
      </span>
      <span className="sz-hub__marbles">
        {LOOKS.map((look) => (
          <span key={look} style={nth(look)}>
            <RacePiece game="ludo" look={look} />
          </span>
        ))}
      </span>
    </>
  ),
  arbaa: (
    <span className="sz-hub__sweets">
      {([1, 2, 1, 1, 2, 1, 1] as const).map((player, i) => (
        <span key={i} style={nth(i)}>
          <Disc player={player} />
        </span>
      ))}
    </span>
  ),
  chess: (
    <>
      <svg className="sz-hub__squares" viewBox="0 0 8 4" preserveAspectRatio="none">
        <rect width="8" height="4" fill="hsl(38 52% 80%)" />
        <path d={DARK} fill="hsl(26 48% 30%)" />
      </svg>
      <span className="sz-hub__pieces">
        <span>
          <ChessPiece type="k" colour="b" />
        </span>
        <span>
          <ChessPiece type="n" colour="w" />
        </span>
        <span>
          <ChessPiece type="p" colour="w" />
        </span>
      </span>
    </>
  ),
  solitare: (
    <>
      <span className="sz-hub__tree">
        <OrangeTree suit="H" count={13} still />
      </span>
      <span className="sz-hub__column">
        {[card('H', 13), card('S', 12), card('D', 11), card('C', 10)].map((one, i) => (
          <span key={one.id} style={nth(i)}>
            <PlayingCard card={one} decorative large />
          </span>
        ))}
      </span>
    </>
  ),
  '2048': (
    <span className="sz-hub__tray">
      <SoapPicture tiles={TRAY} size={400} />
    </span>
  ),
  microbus: (
    <>
      <img className="sz-hub__street" src="/assets/games/microbus/street.webp" alt="" loading="lazy" />
      <span className="sz-hub__cars">
        {['suzuki', 'truck', 'ours', 'tuk', 'saba'].map((name) => (
          <img key={name} src={`/assets/games/microbus/${name}.webp`} alt="" loading="lazy" />
        ))}
      </span>
    </>
  ),
  siniyeh: (
    <>
      <Street />
      <img className="sz-hub__customers" src="/assets/games/siniyeh/customers.webp" alt="" loading="lazy" />
      <span className="sz-sin__awning" />
      <span className="sz-hub__pastry">
        {Array.from({ length: 27 }, (_, i) => [0, 2, 1, 3, 5, 4, 6][(i * 3) % 7]).map((kind, i) => (
          <span key={i}>
            <Sweet kind={kind} />
          </span>
        ))}
      </span>
    </>
  ),
  kahraba: (
    <span className="sz-hub__power">
      <img className="sz-hub__roofs" src="/assets/games/kahraba/street.webp" alt="" loading="lazy" />
      <img className="sz-hub__home" src="/assets/games/kahraba/house.webp" alt="" loading="lazy" />
    </span>
  ),
} as const;

export type WorldSlug = keyof typeof SCENES;
