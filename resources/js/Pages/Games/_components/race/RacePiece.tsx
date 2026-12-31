import React from 'react';
import type { RaceGameSlug } from '@/Domain/cards/types';

/** The pieces, by the arm (برسيس) or the colour (لودو) they belong to. Facing players stand apart the most. */
const PAWNS = [
  { name: 'الأبيض', base: '#f4e6c8', shade: '#cfb283', light: '#fffdf6', line: '#5b3a20' },
  { name: 'الفيروزي', base: '#2fb3aa', shade: '#157a76', light: '#a6ece3', line: '#083a3b' },
  { name: 'الأسود', base: '#40302b', shade: '#1d1210', light: '#a78a7d', line: 'var(--sz-ebony-edge, #0d0605)' },
  { name: 'الأصفر', base: '#eab535', shade: '#b07a16', light: '#ffeaa6', line: '#563606' },
] as const;

const MARBLES = [
  { name: 'الأحمر', base: '#d62841', shade: '#8a0f26', light: '#ff9aa6', line: '#4c0514' },
  { name: 'الأخضر', base: '#17a268', shade: '#0a6440', light: '#97ecc4', line: '#03301d' },
  { name: 'الأصفر', base: '#f0a722', shade: '#b06a08', light: '#ffe39c', line: '#4f2d02' },
  { name: 'الأزرق', base: '#2f74e6', shade: '#143f94', light: '#acccff', line: '#081f4f' },
] as const;

/** What a set of pieces is called, for a screen reader. */
export const pieceName = (game: RaceGameSlug, look: number): string => (game === 'barsis' ? PAWNS : MARBLES)[look].name;

/** The colour a player's marks on the board take. */
export const pieceColour = (game: RaceGameSlug, look: number): string => (game === 'barsis' ? PAWNS : MARBLES)[look].base;

const BODY =
  'M12 14.6c2 0 3.7.5 3.7 1.3 0 .6-.7.9-1.5 1.1.3 3.8 2.3 5.6 2.9 9.1 2.3.7 3.7 2 3.7 3.7 0 2.4-3.9 3.6-8.8 3.6s-8.8-1.2-8.8-3.6c0-1.7 1.4-3 3.7-3.7.6-3.5 2.6-5.3 2.9-9.1-.8-.2-1.5-.5-1.5-1.1 0-.8 1.7-1.3 3.7-1.3z';
const BODY_SHADE = 'M14.1 17c.3 3.8 2.4 5.6 3 9.1 2.3.7 3.7 2 3.7 3.7 0 2.4-3.9 3.6-8.8 3.6 3.2-.8 4.6-2.2 4.2-4.4-.5-3.2-2.9-6.4-2.6-11.9z';

/** A head each, so the pieces differ by more than their colour: a ball, a dome, a fez and a diamond. */
const HEADS = [
  { shape: 'M12 3.4a5.7 5.7 0 1 1 0 11.4 5.7 5.7 0 0 1 0-11.4z', shade: 'M14.6 4a5.7 5.7 0 0 1-2.6 10.8c3.6-2.4 4.2-7.4 2.6-10.8z' },
  { shape: 'M12 .8c.9 2.7 5.6 4.6 5.6 8.8 0 3.1-2.3 5.2-5.6 5.2s-5.6-2.1-5.6-5.2C6.4 5.4 11.1 3.5 12 .8z', shade: 'M12 .8c.9 2.7 5.6 4.6 5.6 8.8 0 3.1-2.3 5.2-5.6 5.2 4.2-3 3.2-8.8 0-14z' },
  { shape: 'M8 4.4c0-.9 1.8-1.5 4-1.5s4 .6 4 1.5l1.5 9.4c-1.2.7-3.2 1-5.5 1s-4.3-.3-5.5-1z', shade: 'M14 3.1c1.2.3 2 .7 2 1.3l1.5 9.4c-1.2.7-3.2 1-5.5 1 2.7-2.5 2.7-7.7 2-11.7z' },
  { shape: 'M12 1.2l5.7 6.9-5.7 6.7-5.7-6.7z', shade: 'M12 1.2l5.7 6.9-5.7 6.7z' },
] as const;

function Pawn({ look }: { look: number }): React.ReactElement {
  const { base, shade, light, line } = PAWNS[look];
  const head = HEADS[look];
  return (
    <svg viewBox="0 0 24 36" aria-hidden="true">
      <g stroke={line} strokeWidth="1.5" strokeLinejoin="round" fill={base}>
        <path d={BODY} />
        <path d={head.shape} />
      </g>
      <path fill={shade} d={BODY_SHADE} />
      <path fill={shade} d={head.shade} />
      <g fill="none" stroke={light} strokeWidth="1.3" strokeLinecap="round">
        <path d="M10.2 18.4c-.3 2.9-1.7 5-2.2 7.4M6.5 29.2c.6-.6 1.3-1 2.2-1.3" />
        <path d={look === 3 ? 'M9.2 7.9l2-2.4' : 'M9 8.9c.1-1.3.7-2.2 1.7-2.9'} />
      </g>
    </svg>
  );
}

/** A shape in the heart of each marble, for the same reason. */
const HEARTS = [
  'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8z',
  'M12 7.4l4.8 8.2H7.2z',
  'M8.4 8.4h7.2v7.2H8.4z',
  'M12 6.8l5.2 5.2-5.2 5.2L6.8 12z',
] as const;

function Marble({ look }: { look: number }): React.ReactElement {
  const { base, shade, light, line } = MARBLES[look];
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10.7" fill={base} stroke={line} strokeWidth="1" />
      <path fill={shade} d="M21.98 9.88A10.2 10.2 0 0 1 3.17 17.1c4.7 3.6 14.5 2.6 18.81-7.22z" />
      <path fill={light} opacity=".55" d="M16.9 17.9c1.5-1.2 2.5-2.8 2.9-4.5.5 2.7-1 5.7-3.8 6.9-.7.3-.2-1.5.9-2.4z" />
      <path fill="#fff" d={HEARTS[look]} />
      <path fill="#fff" opacity=".85" d="M5.2 8.6C6.3 5.9 8.8 4 11.4 3.9c1.2 0 .8 1-.2 1.3-2 .6-3.3 1.8-4.2 3.7-.6 1.2-2.3.9-1.8-.3z" />
    </svg>
  );
}

/** One piece: a turned pawn that stands on the cloth, or a glass marble. */
export default function RacePiece({ game, look }: { game: RaceGameSlug; look: number }): React.ReactElement {
  return game === 'barsis' ? <Pawn look={look} /> : <Marble look={look} />;
}
