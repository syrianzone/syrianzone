import React from 'react';
import type { FamilyMood } from '../../_lib/kahraba/scene';
import type { PersonId } from '../../_lib/kahraba/talk';
import { NAVY } from '../table/looks';
import { Person } from './family';
import './facade.css';

const WINDOWS: readonly { x: number; y: number; who: PersonId }[] = [
  { x: 48, y: 70, who: 'sister' },
  { x: 176, y: 70, who: 'brother' },
  { x: 48, y: 150, who: 'mother' },
  { x: 176, y: 150, who: 'father' },
  { x: 38, y: 228, who: 'grandma' },
  { x: 186, y: 228, who: 'neighbour' },
];

interface FacadeProps {
  lit: boolean;
  /** How they take it. */
  mood: FamilyMood;
}

/** The house from the street, with everybody at a window: 300 by 312, and always on the ground. */
export function Facade({ lit, mood }: FacadeProps): React.ReactElement {
  return (
    <svg className={lit ? 'sz-kah-face sz-kah-face--lit' : 'sz-kah-face'} viewBox="0 0 300 312" preserveAspectRatio="xMidYMax meet" aria-hidden="true">
      <g stroke={NAVY} strokeWidth="4" strokeLinejoin="round" strokeLinecap="round">
        <path fill="none" strokeWidth="3" d="M70 26V8M70 26l-13 12M70 26l13 12" />
        <path fill="#dfe6f0" d="M52 6c4 16 20 22 34 14z" />
        <path fill="none" strokeWidth="3" d="M190 40V28M238 40V28" />
        <rect x="180" y="4" width="68" height="28" rx="8" fill="#e8483a" />
        <path fill="none" stroke="#ff9d8a" strokeWidth="3" d="M190 12h30" />
        <path fill="#c9ad79" d="M14 38h272v16H14z" />
        <path fill="#ecd7ab" d="M24 54h252v254H24z" />
        <path fill="#d3b987" stroke="none" d="M26 56h248v9H26zM26 138h248v6H26zM26 217h248v6H26z" />
        <path fill="none" stroke="#d3b987" strokeWidth="2.5" d="M150 66v70M150 146v70M34 92h8M34 168h8M260 92h8M260 168h8M142 104h16M142 186h16" />
      </g>
      {WINDOWS.map(({ x, y, who }) => (
        <g key={who}>
          <rect className="sz-kah-face__pane" x={x} y={y} width="76" height="56" rx="5" stroke={NAVY} strokeWidth="4" />
          <svg x={x + 2} y={y + 2} width="72" height="52" viewBox="0 0 72 52">
            <Person who={who} mood={mood} x={12} y={2} width={48} height={55} />
            <rect className="sz-kah-face__dark" width="72" height="52" />
          </svg>
          <path fill="none" stroke={NAVY} strokeWidth="4" strokeLinejoin="round" d={`M${x} ${y}h76v56H${x}z`} />
          <path fill="#c9ad79" stroke={NAVY} strokeWidth="3.5" strokeLinejoin="round" d={`M${x - 5} ${y + 54}h86v8H${x - 5}z`} />
        </g>
      ))}
      <g stroke={NAVY} strokeWidth="4" strokeLinejoin="round">
        <path fill="#5c3320" d="M126 308v-58c0-26 48-26 48 0v58z" />
        <path className="sz-kah-face__pane" d="M133 264v-12c0-18 34-18 34 0v12z" strokeWidth="3" />
        <circle cx="163" cy="284" r="3.5" fill="#ffc62e" strokeWidth="2.5" />
        <path fill="#4a5272" d="M4 306h292v6H4z" strokeWidth="3" />
      </g>
      <g className="sz-kah-face__lantern">
        <path fill="#ffe28a" stroke={NAVY} strokeWidth="3" d="M144 226h12l3 10h-18z" />
      </g>
    </svg>
  );
}
