import React from 'react';
import { cn } from '@/Lib/utils';
import type { Player } from '../../_lib/arbaa';

/** Sesame seeds, spread around the biscuit in one spiral. */
const SESAME =
  'M18.1 21.3l-0.5 1.5M21.0 16.3l-1.3 -1.0M13.9 18.2l0.4 1.5M17.8 27.8l0.6 -1.5M28.6 22.5l-1.4 0.8M11.9 24.2l-0.3 -1.6M29.8 18.0l1.5 -0.7M19.3 8.7l-1.6 -0.4M28.7 28.4l0.8 -1.4M7.2 19.9l1.0 1.2M29.7 10.8l-1.5 0.6M19.4 33.8l-0.0 -1.6M10.7 9.5l1.5 0.5M34.0 21.2l-0.9 1.3M9.0 28.6l-0.9 -1.3M22.4 6.3l1.5 -0.4M27.3 31.9l-0.1 1.6M6.5 15.8l-1.5 -0.6M33.3 14.2l1.0 -1.2M13.6 33.6l0.8 1.4M15.4 5.0l-1.6 0.3M34.1 28.3l0.2 -1.6';

/** «برازق»: thin and golden, sesame all over and pistachio pressed into it. */
const BARAZEK = (
  <>
    <circle cx="20" cy="20" r="19" fill="#a8641c" />
    <circle cx="20" cy="19.4" r="18.2" fill="#dd9632" />
    <circle cx="19" cy="17.6" r="13.4" fill="#e9ab48" />
    <path d={SESAME} stroke="#fff3d2" strokeWidth="1.7" strokeLinecap="round" fill="none" />
    <path d="M11.4 15.4l3.6-2.4M24.6 12l3.6 2.8M26.4 25l-3.6 3.2M12.6 24.6l3.2 3.2" stroke="#5f8a2c" strokeWidth="2.7" strokeLinecap="round" fill="none" />
  </>
);

/** «غريبة»: a thick white ring with half a pistachio in its middle. */
const GHRAIBEH = (
  <>
    <circle cx="20" cy="20" r="19" fill="#c9a874" />
    <circle cx="20" cy="19.2" r="18.2" fill="#fff7e4" />
    <path d="M7.6 13.4A14 14 0 0 1 20 5.6" stroke="#fff" strokeWidth="2.6" strokeLinecap="round" fill="none" />
    <circle cx="20" cy="20" r="8.6" fill="#e2c792" />
    <circle cx="20" cy="21" r="7.4" fill="#f2dfb8" />
    <ellipse cx="20" cy="20" rx="5.6" ry="3.9" fill="#5f8a2c" transform="rotate(-28 20 20)" />
    <path d="M16.6 20.6q3-3 6.4-2.8" stroke="#a9cd62" strokeWidth="1.5" strokeLinecap="round" fill="none" />
  </>
);

export interface DiscProps {
  player: Player;
  className?: string;
  style?: React.CSSProperties;
}

/** What each side plays with: two sweets from the same Damascene tin, told apart by shape as well as by colour. */
export function Disc({ player, className, style }: DiscProps): React.ReactElement {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={cn('block h-full w-full', className)} style={style}>
      {player === 1 ? BARAZEK : GHRAIBEH}
    </svg>
  );
}
