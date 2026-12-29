import React from 'react';
import type { Kind } from '../../_lib/siniyeh/tray';

// What lies on the tray. Every sweet fills one cell of 40 × 40 and is told apart
// by its shape as well as by its colour.

const Base = ({ edge, fill, light }: { edge: string; fill: string; light: string }): React.ReactElement => (
  <>
    <rect x="1" y="2" width="38" height="37" rx="7" fill={edge} />
    <rect x="1" y="1" width="38" height="35" rx="7" fill={fill} />
    <path fill="none" stroke={light} strokeWidth="2" strokeLinecap="round" d="M7 4.5h22" />
  </>
);

/** Chopped pistachio, wherever it falls. */
const Pistachio = ({ d, dark = '#4d7a1f', light = '#9cc84a' }: { d: string; dark?: string; light?: string }): React.ReactElement => (
  <>
    <path fill="none" stroke={dark} strokeWidth="3.6" strokeLinecap="round" d={d} />
    <path fill="none" stroke={light} strokeWidth="1.5" strokeLinecap="round" d={d} />
  </>
);

/** «بقلاوة»: thin leaves of pastry cut into diamonds, a heart of pistachio. */
const BAKLAVA = (
  <>
    <Base edge="#9a5210" fill="#e89a22" light="#ffd77a" />
    <path fill="#f7b843" d="M20 4L36 18.5 20 33 4 18.5z" />
    <path fill="none" stroke="#b7690f" strokeWidth="1.8" d="M20 4L36 18.5 20 33 4 18.5zM12 11.2L28 25.8M28 11.2L12 25.8" />
    <path fill="#5f8f28" d="M20 11.5l7.5 7-7.5 7-7.5-7z" />
    <path fill="#a7d052" d="M20 13.8l4.8 4.5-4.8 2.6-4.8-2.6z" />
  </>
);

const THREADS = Array.from({ length: 18 }, (_, i) => {
  const at = (i / 18) * Math.PI * 2;
  const [x, y] = [Math.cos(at), Math.sin(at)];
  const bend = at + 0.42;
  return `M${(20 + x * 10).toFixed(1)} ${(19 + y * 10).toFixed(1)}L${(20 + Math.cos(bend) * 17.6).toFixed(1)} ${(19 + Math.sin(bend) * 17.6).toFixed(1)}`;
}).join('');

/** «مبرومة»: a slice of the roll, threads of golden pastry around a thick heart of pistachio. */
const MABROUMA = (
  <>
    <circle cx="20" cy="20.6" r="18.6" fill="#8a4d10" />
    <circle cx="20" cy="19" r="18.4" fill="#dd9026" />
    <path stroke="#ffd070" strokeWidth="2" strokeLinecap="round" d={THREADS} />
    <circle cx="20" cy="19" r="12.2" fill="#4c7a1e" />
    <circle cx="20" cy="18.4" r="10.8" fill="#6fa52f" />
    <Pistachio dark="#8fc245" light="#cdea86" d="M14 15l2 1M20 12l1.6 1.4M25.4 17l1.2 1.6M15 22l1.6 1.4M21 19l1.8.6M22 25l1.8-1" />
  </>
);

/** «راحة»: a cube of rose, dusted with sugar. */
const RAHA = (
  <>
    <Base edge="#b8285d" fill="#f0578c" light="#ffd0e0" />
    <path fill="#ff8fb5" d="M7 6h26c2 0 3 1 3 3v9c-9 5-23 5-32 0V9c0-2 1-3 3-3z" />
    <g fill="#fff">
      <circle cx="11" cy="11" r="2.1" />
      <circle cx="19" cy="8.6" r="1.4" />
      <circle cx="28" cy="11.4" r="2.3" />
      <circle cx="15" cy="17" r="1.5" />
      <circle cx="24" cy="18.4" r="1.9" />
      <circle cx="31.6" cy="19.6" r="1.4" />
      <circle cx="9.4" cy="22" r="1.4" />
      <circle cx="19" cy="26" r="1.7" />
      <circle cx="29" cy="28" r="1.5" />
    </g>
  </>
);

/** «نابلسية»: an orange crust over white cheese that runs out at the bottom. */
const NABULSIYEH = (
  <>
    <rect x="1" y="2" width="38" height="37" rx="7" fill="#c9b48a" />
    <rect x="1" y="1" width="38" height="36" rx="7" fill="#fff8e3" />
    <path fill="#f0601c" d="M8 1h24a7 7 0 0 1 7 7v16c0 5-5 2.6-6 5.6-1 3-5 2.6-6-.4-1-3-5-2.4-6 1.4-1 3.6-5.6 3.2-6-.6-.4-3.6-4.6-3.6-5.6-1C8 32 1 30 1 24V8a7 7 0 0 1 7-7z" />
    <path fill="none" stroke="#ff9a57" strokeWidth="2.2" strokeLinecap="round" d="M7 5h22M9 11h6M20 10h9M12 17h9M26 17h6M8 23h6" />
    <Pistachio d="M17 13.6l1.4 1M27 22l1.6-.6M19 22.6l1.2 1" />
  </>
);

/** «حلاوة الجبن»: two white rolls full of cream, with a petal of rose. */
const HALAWEH = (
  <>
    {[0, 19].map((y) => (
      <g key={y} transform={`translate(0 ${y})`}>
        <rect x="1" y="1.6" width="38" height="18" rx="8.6" fill="#c7b08a" />
        <rect x="1" y="1" width="38" height="16.6" rx="8.3" fill="#fbf1d9" />
        <ellipse cx="33.4" cy="9.3" rx="4.6" ry="7" fill="#fff" stroke="#dcc79c" strokeWidth="1.6" />
        <path fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" d="M9 4.6h16" />
        <path fill="none" stroke="#e2cfa6" strokeWidth="1.6" strokeLinecap="round" d="M6 12.6h19" />
      </g>
    ))}
    <Pistachio d="M10 9l1.6.8M18 8.4l1.4 1.2M12 28l1.6.8" />
    <path fill="#e2557f" d="M19 26.4c3-2.4 6-1 5.6 1.8-.6 2.6-4.4 2.4-5.6-1.8z" />
  </>
);

/** An almond lying on its side, its point to the right. */
const ALMOND = 'M-12 0C-12-6.6-6-8.8-.6-8.2 5-7.6 9-4.4 13 0 9 4.4 5 7.6-.6 8.2-6 8.8-12 6.6-12 0z';

/** «ملبّس»: almonds under a shell of blue sugar. */
const MLABBAS = (
  <>
    {[
      { x: 13.4, y: 11, turn: -24 },
      { x: 27.4, y: 20.4, turn: 148 },
      { x: 13.6, y: 29.6, turn: 18 },
    ].map(({ x, y, turn }) => (
      <g key={y} transform={`translate(${x} ${y}) rotate(${turn})`}>
        <path d={ALMOND} fill="#8ccbfb" stroke="#1d5c9e" strokeWidth="2" strokeLinejoin="round" />
        <path fill="none" stroke="#eef9ff" strokeWidth="2.4" strokeLinecap="round" d={turn === 148 ? 'M5 4.4q-4.4 2.2-9 .8' : 'M-7.4-3.2q3.6-2.6 8.2-1.6'} />
      </g>
    ))}
  </>
);

/** «تمر»: two dates, each with an almond in it. */
const DATES = (
  <>
    {[10.4, 29.6].map((x) => (
      <g key={x}>
        <rect x={x - 9} y="2" width="18" height="37" rx="9" fill="#3a130c" />
        <rect x={x - 9} y="1" width="18" height="36" rx="9" fill="#8b3520" />
        <path fill="none" stroke="#c56a45" strokeWidth="2" strokeLinecap="round" d={`M${x - 5.4} 9v15`} />
        <path fill="#5a1d10" d={`M${x} 5.6c5 6.4 5 20 0 26.6-5-6.6-5-20.2 0-26.6z`} />
        <path fill="#f7dfb0" d={`M${x} 9c3.6 5 3.6 15 0 20-3.6-5-3.6-15 0-20z`} />
      </g>
    ))}
  </>
);

const SWEETS: readonly React.ReactElement[] = [BAKLAVA, MABROUMA, RAHA, NABULSIYEH, HALAWEH, MLABBAS, DATES];

/** The blocks of the classic game: the same seven colours, with nothing on them. */
const BLOCKS = [
  ['#ffc02e', '#ffe08a', '#c47a06'],
  ['#5fb53a', '#a5e07a', '#2f7318'],
  ['#f0578c', '#ffa9c6', '#a81f52'],
  ['#f36a25', '#ffae7c', '#a83a08'],
  ['#fbf1d9', '#ffffff', '#c3ac80'],
  ['#4aa6ee', '#a5dafd', '#1b62a5'],
  ['#9b5ce0', '#cfa8fb', '#5a2a9a'],
] as const;

export const Block = ({ kind }: { kind: Kind }): React.ReactElement => {
  const [fill, light, dark] = BLOCKS[kind];
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true">
      <rect x="1" y="1" width="38" height="38" rx="7" fill={dark} />
      <path fill={light} d="M8 1h24a7 7 0 0 1 5 2l-7 7H10L3 3a7 7 0 0 1 5-2z" />
      <path fill={fill} d="M3 3l7 7v20l-7 7a7 7 0 0 1-2-5V8a7 7 0 0 1 2-5z" opacity=".75" />
      <rect x="8" y="8" width="24" height="24" rx="4" fill={fill} />
      <path fill="none" stroke={light} strokeWidth="2.4" strokeLinecap="round" d="M12 12.4h10" opacity=".9" />
    </svg>
  );
};

export const Sweet = ({ kind }: { kind: Kind }): React.ReactElement => (
  <svg viewBox="0 0 40 40" aria-hidden="true">
    {SWEETS[kind]}
  </svg>
);
