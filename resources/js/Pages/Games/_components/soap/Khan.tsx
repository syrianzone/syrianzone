import React, { useLayoutEffect, useRef } from 'react';
import { prefersStill } from '../../_lib/cardFlight';
import type { SoapTable } from '../../_lib/use2048';
import { LEAN } from './SoapTray';

/** A pointed arch 176 wide on its two piers. */
const ARCH = 'M12 640V122A106 106 0 0 1 100 17.500A106 106 0 0 1 188 122V640';

/** An arch of the soap khan, of light and dark stones by turns. */
export function Arch({ className }: { className: string }): React.ReactElement {
  return (
    <svg viewBox="0 0 200 640" className={`sz-soap__arch ${className}`} fill="none" aria-hidden="true">
      <path d={ARCH} className="sz-soap__niche" />
      <path d={ARCH} className="sz-soap__stones" />
      <path d={ARCH} className="sz-soap__stones sz-soap__stones--light" />
    </svg>
  );
}

/** The brass lamp under the arch. It swings with every push. */
export function Lamp({ push }: { push: SoapTable['push'] }): React.ReactElement {
  const hung = useRef<SVGSVGElement | null>(null);
  useLayoutEffect(() => {
    const lamp = hung.current;
    if (!push?.moved || !lamp || prefersStill()) return;
    const [x, y] = LEAN[push.dir];
    const turn = (x || y * 0.4) * 5;
    // From wherever the last push left it.
    const now = getComputedStyle(lamp).transform;
    lamp.animate([{ transform: now }, ...[turn, -turn * 0.6, turn * 0.32, -turn * 0.14, 0].map((deg) => ({ transform: `rotate(${deg}deg)` }))], {
      duration: 2_200,
      easing: 'ease-in-out',
    });
  }, [push]);
  return (
    <svg ref={hung} viewBox="0 0 64 150" className="sz-soap__lamp" preserveAspectRatio="xMidYMin meet" aria-hidden="true">
      <circle cx="32" cy="103" r="31" fill="#ffd766" opacity="0.13" />
      <circle cx="32" cy="103" r="22" fill="#ffd766" opacity="0.2" />
      <path d="M32-400V58" stroke="#c39a3e" strokeWidth="1.6" strokeDasharray="4 2.200" />
      <path d="M32 54C36 58 41 62 42 69H22C23 62 28 58 32 54Z" fill="#d9ad4a" />
      <path d="M20 69H44L50 88 44 122H20L14 88Z" fill="#ffcf5c" />
      <path d="M26 69H38L41 88 38 122H26L23 88Z" fill="#fff0ae" />
      <path d="M20 69H44M14 88H50M20 122H44M20 69L14 88 20 122M44 69L50 88 44 122M26 69L23 88 26 122M38 69L41 88 38 122" stroke="#9c7426" strokeWidth="1.800" fill="none" />
      <path d="M18 122H46L41 131H36L32 141 28 131H23Z" fill="#d9ad4a" />
    </svg>
  );
}
