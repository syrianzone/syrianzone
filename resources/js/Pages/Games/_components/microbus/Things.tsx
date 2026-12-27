import React from 'react';
import type { View } from '../../_lib/microbus/scene';
import { NAVY } from '../table/looks';

// Things inside the bus.

/** The rubber-ball horn. */
export function Horn(): React.ReactElement {
  return (
    <svg viewBox="0 0 56 56" aria-hidden="true">
      <g stroke={NAVY} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round">
        <path fill="#ffc62e" d="M24 25L45 9c4-3 8 1 8 7v24c0 6-4 10-8 7L24 31z" />
        <path fill="#fff3c4" d="M44 10c5-4 9 0 9 6v24c0 6-4 10-9 7-4-8-4-29 0-37z" />
        <path fill="#b8860b" d="M19 24h7v8h-7z" />
        <path fill="#d8352f" d="M19 22c-6-7-16-3-16 6s10 13 16 6z" />
        <path fill="none" stroke="#fff" strokeWidth="2.4" d="M8 25c1-2 3-3 5-3" />
      </g>
    </svg>
  );
}

export function Hen(): React.ReactElement {
  return (
    <svg viewBox="0 0 64 56" aria-hidden="true">
      <g stroke={NAVY} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round">
        <g className="sz-bus__legs" fill="none" stroke="#e8871e" strokeWidth="3">
          <path d="M28 43v9h-5m5 0h4" />
          <path d="M36 43v9h-5m5 0h4" />
        </g>
        <path fill="#c96a2b" d="M50 18c8-4 11 2 9 8 3 2 2 7-2 8l-9 2z" />
        <path fill="#fff7ea" d="M16 14c1-8 14-9 16 1 2 7 8 9 14 7l8-4c3 16-8 28-24 28S12 36 14 26z" />
        <path fill="#f0d9bd" d="M28 28c8-3 16 0 17 3-3 7-14 8-17-3z" />
        <path fill="#e5483f" d="M16 9c-3-5 2-7 4-4 1-5 6-4 6 0 4-2 6 3 3 6zM13 20c-4 1-4 8 0 8 3 0 4-5 3-8z" />
        <path fill="#ffb02e" d="M14 15l-8 3 8 3z" />
      </g>
      <circle cx="21" cy="15" r="2.4" fill={NAVY} />
    </svg>
  );
}

/** The one that nods in the back window. */
export function Dog(): React.ReactElement {
  return (
    <svg viewBox="0 0 48 44" aria-hidden="true">
      <g stroke={NAVY} strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round">
        <path fill="#b9783f" d="M12 42c-3-12 4-19 13-19s15 6 13 19z" />
        <g className="sz-bus__nod">
          <path fill="#d49a5c" d="M10 16c0-9 7-13 15-13s14 4 14 13c0 8-6 13-14 13S10 24 10 16z" />
          <path fill="#8a5427" d="M11 9C5 8 2 14 5 23c4 1 7-3 8-8zM38 9c6-1 9 5 6 14-4 1-7-3-8-8z" />
          <path fill="#fff" d="M19 20c0-4 12-4 12 0 0 6-12 6-12 0z" />
          <path fill={NAVY} d="M22 18h6l-3 3z" />
          <path fill="#ff8fa3" d="M23 25h4v4c0 3-4 3-4 0z" />
          <circle cx="19" cy="13" r="1.6" fill={NAVY} />
          <circle cx="31" cy="13" r="1.6" fill={NAVY} />
        </g>
      </g>
    </svg>
  );
}

/** So many people pay together. */
export function Crowd({ people }: { people: number }): React.ReactElement {
  return (
    <svg className="sz-bus__crowd" viewBox={`0 0 ${people * 15 + 3} 22`} aria-hidden="true">
      {Array.from({ length: people }, (_, i) => (
        <g key={i} transform={`translate(${i * 15 + 1.5} 0)`} fill={NAVY}>
          <circle cx="7.5" cy="5.8" r="4.8" />
          <path d="M.5 21.5c0-12 14-12 14 0z" />
        </g>
      ))}
    </svg>
  );
}

/** Its tip is at 22, 3 of 48 by 58. */
export function Finger(): React.ReactElement {
  return (
    <svg viewBox="0 0 48 58" aria-hidden="true">
      <path fill="#fffdf6" stroke={NAVY} strokeWidth="3.5" strokeLinejoin="round" d="M17 34V8c0-7 10-7 10 0v16c1-4 8-4 8 1v1c1-4 8-3 8 2v13c0 9-6 14-14 14h-4c-6 0-9-3-12-8L6 37c-3-5 3-9 7-5z" />
      <path fill="none" stroke={NAVY} strokeWidth="2.5" strokeLinecap="round" d="M27 25v8M35 27v7" />
    </svg>
  );
}

/** The game's mark, in one colour. */
export function SteeringWheel(): React.ReactElement {
  return (
    <svg viewBox="0 0 100 100" fill="none" stroke="currentColor" strokeWidth="9" strokeLinecap="round" aria-hidden="true">
      <circle cx="50" cy="50" r="42" />
      <circle cx="50" cy="50" r="11" />
      <path d="M50 61v31M39 47L10 40M61 47l29-7" />
    </svg>
  );
}

/** Where the line ends. */
export function BusStop(): React.ReactElement {
  return (
    <svg className="sz-bus__stop" viewBox="0 0 22 32" aria-hidden="true">
      <path stroke="#fffdf6" strokeWidth="3" strokeLinecap="round" d="M11 18v12" />
      <rect x="1.4" y="1.4" width="19.2" height="18" rx="4" fill="#2f7de1" stroke={NAVY} strokeWidth="2.4" />
      <path fill="#fff" d="M5 14.4V8c0-1.7 1-2.6 2.6-2.6h6.8C16 5.4 17 6.3 17 8v6.4z" />
      <path fill="#2f7de1" d="M6.8 7.6h8.4v3H6.8z" />
    </svg>
  );
}

/** How far along the line we are. */
export function SmallBus(): React.ReactElement {
  return (
    <svg viewBox="0 0 34 20" aria-hidden="true">
      <path fill="#fffdf6" stroke={NAVY} strokeWidth="2.4" d="M2 15V7c0-3 2-5 5-5h22c2 0 3 2 3 4v9z" />
      <path fill="#25304f" d="M5 5h6v5H5zM13 5h6v5h-6zM21 5h8v5h-8z" />
      <circle cx="9" cy="16" r="3" fill={NAVY} />
      <circle cx="25" cy="16" r="3" fill={NAVY} />
    </svg>
  );
}

const BROWS: Record<View['driver'], string> = {
  calm: 'M34 17c10-5 22-5 30-1M96 16c8-4 20-4 30 1',
  happy: 'M34 14c10-6 22-6 30-1M96 13c8-5 20-5 30 1',
  angry: 'M34 11c12 1 22 5 30 11M96 22c8-6 18-10 30-11',
};
const TREES = ['#2fa866', '#ffc62e', '#ef5a4c'];

/** The driver's eyes in his mirror, and three trees hanging from it: one dries up with each mistake. */
export function Mirror({ lives, mood }: { lives: number; mood: View['driver'] }): React.ReactElement {
  return (
    <svg viewBox="0 0 160 84" aria-hidden="true">
      <path stroke={NAVY} strokeWidth="7" d="M80 0v8" />
      <rect x="6" y="4" width="148" height="42" rx="19" fill={NAVY} />
      <rect x="11" y="8" width="138" height="34" rx="15" fill="#e9b88f" />
      <path fill="#d49c71" d="M11 23a15 15 0 0 1 15-15h108a15 15 0 0 1 15 15l-4-4H15z" />
      <path fill="none" stroke={NAVY} strokeWidth="4.6" strokeLinecap="round" d={BROWS[mood]} />
      {mood === 'happy' ? (
        <path fill="none" stroke={NAVY} strokeWidth="3.5" d="M38 30c5-10 17-10 22 0M100 30c5-10 17-10 22 0" />
      ) : (
        <>
          <path fill="#fff" stroke={NAVY} strokeWidth="2" d="M36 28c5-9 21-9 27 0-6 8-21 8-27 0zM97 28c6-9 22-9 27 0-6 8-21 8-27 0z" />
          <g className="sz-bus__look" fill="#3a2418">
            <circle cx="50" cy="28" r="5.4" />
            <circle cx="111" cy="28" r="5.4" />
          </g>
        </>
      )}
      <path fill="#fff" opacity=".3" d="M120 8h12L112 42h-12z" />
      {TREES.map((colour, i) => (
        <g key={colour} transform={`translate(${50 + i * 30} 46)`}>
          <g className={i < lives ? 'sz-bus__tree' : 'sz-bus__tree sz-bus__tree--gone'} style={{ '--i': i } as React.CSSProperties}>
            <path stroke={NAVY} strokeWidth="2" d="M0 0v6" />
            <path fill={colour} stroke={NAVY} strokeWidth="2.2" strokeLinejoin="round" d="M0 5l8 11h-4l7 9h-4l6 10h-26l6-10h-4l7-9h-4z" />
          </g>
        </g>
      ))}
    </svg>
  );
}
