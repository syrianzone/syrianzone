import React from 'react';

const SHELL = 'M20 2c9.7 0 17 10.6 17 25S29.7 52 20 52 3 41.4 3 27 10.3 2 20 2z';
const SPOTS = [[13, 14, 2.2], [24, 11, 1.7], [29, 20, 2.3], [11, 25, 1.7], [20, 21, 1.4], [27, 31, 1.8], [14, 36, 2.3], [22, 42, 1.8], [30, 39, 1.3]] as const;
const TEETH = [13, 18, 23, 28, 33, 38, 43];

/** The speckled back of a cowrie: the side that counts for nothing. */
export function CowrieBack(): React.ReactElement {
  return (
    <svg viewBox="0 0 40 54" aria-hidden="true">
      <path fill="#b9773a" stroke="#5e3416" strokeWidth="1.5" d={SHELL} />
      <path fill="#e3ab6a" d="M19 5c7 0 12.5 9 12.5 21S26 46 19 46 6.5 38 6.5 26 12 5 19 5z" />
      {SPOTS.map(([cx, cy, r]) => (
        <circle key={`${cx}${cy}`} cx={cx} cy={cy} r={r} fill="#7f4720" />
      ))}
      <path fill="none" stroke="#fff3dc" strokeWidth="2.6" strokeLinecap="round" opacity=".9" d="M9.5 21c.9-5 3-8.7 6-10.9" />
    </svg>
  );
}

/** Its mouth, with its teeth: the side that counts. */
export function CowrieMouth(): React.ReactElement {
  return (
    <svg viewBox="0 0 40 54" aria-hidden="true">
      <path fill="#e9d2ac" stroke="#5e3416" strokeWidth="1.5" d={SHELL} />
      <path fill="#fff6e4" d="M18.5 4.5C11 5.5 5.5 15 5.5 27s5.5 21 13 22.3C15.5 42 14.5 35 15 27s1.5-15 3.5-22.5z" />
      <path fill="#4a2210" d="M20.5 5.5c3 5.5 2.7 12 1.8 20.5-.9 9 .4 16.5-.6 23-3.6-4.5-5.1-12.5-4.5-22 .5-8.5 1-16 3.3-21.5z" />
      <path
        fill="none"
        stroke="#4a2210"
        strokeWidth="1.3"
        strokeLinecap="round"
        d={TEETH.map((y) => `M18 ${y}h-4.5M22 ${y}h4.5`).join('')}
      />
    </svg>
  );
}
