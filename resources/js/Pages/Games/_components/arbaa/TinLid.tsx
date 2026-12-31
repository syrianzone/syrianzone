import React from 'react';

/** Two squares, one turned: the eight-pointed star of the old trays, around the middle of the lid. */
const star = (half: number): string => {
  const points = Array.from({ length: 16 }, (_, i) => {
    const far = i % 2 === 0 ? half : half * 0.765;
    const turn = (i * Math.PI) / 8;
    return `${(35 + far * Math.sin(turn)).toFixed(2)} ${(31.25 - far * Math.cos(turn)).toFixed(2)}`;
  });
  return `M${points.join('L')}z`;
};

/** The lid of the sweets tin, on until the page has opened. */
export default function TinLid(): React.ReactElement {
  return (
    <svg className="sz-tin__lid" viewBox="-2.5 -2.5 75 68.5" preserveAspectRatio="none" aria-hidden="true">
      <rect x="-2.1" y="-2.1" width="74.2" height="67.7" rx="3" fill="#7d1533" stroke="#5b0c22" strokeWidth="0.8" />
      <g fill="none" stroke="#e9b95a">
        <rect x="0.6" y="0.6" width="68.8" height="61.3" rx="1.8" strokeWidth="0.6" />
        <rect x="2.4" y="2.4" width="65.2" height="57.7" rx="1.2" strokeWidth="0.3" />
        <path d={star(23)} strokeWidth="0.7" />
        <path d={star(17)} strokeWidth="0.4" />
      </g>
      <path d={star(11.5)} fill="#e9b95a" />
      <path d={star(7)} fill="#7d1533" />
    </svg>
  );
}
