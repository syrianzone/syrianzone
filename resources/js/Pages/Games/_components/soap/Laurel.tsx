import React from 'react';

/** One leaf, from its stem up. */
const LEAF = 'M0 0C4.2-4.200 4.600-11 0-17C-4.600-11-4.200-4.200 0 0Z';

/** The leaves along one branch, from the bow at the bottom. The two at the number's line are left out, so a long number stands free. */
const LEAVES = [0, 1, 2, 5, 6, 7];

const round = (value: number): number => Math.round(value * 10) / 10;

/** Where each leaf stands on the ring, and which way it leans: along the ring, a little out or in by turns. */
const RING = [-1, 1].flatMap((side) =>
  LEAVES.map((i) => {
    const turn = side * (18 + i * 18.5);
    const angle = ((90 + turn) * Math.PI) / 180;
    return `translate(${round(50 + Math.cos(angle) * 40)} ${round(50 + Math.sin(angle) * 40)}) rotate(${round(turn - side * 90 + side * (i % 2 ? 24 : -20))})`;
  }),
);

/** The wreath stamped into laurel soap, in the colour of the text around it. */
export default function Wreath({ className }: { className?: string }): React.ReactElement {
  return (
    <svg viewBox="0 0 100 100" fill="currentColor" className={className} aria-hidden="true">
      {RING.map((at) => (
        <path key={at} d={LEAF} transform={at} />
      ))}
    </svg>
  );
}

/** One laurel leaf with its vein. */
export function Leaf(): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M3 21C2 11 8 3 21 3c0 13-8 19-16.500 17.200L3.800 21zM5.500 18.700C8 14 11.500 10.500 16 8 11 9.600 7.200 13.400 5.500 18.700z" fillRule="evenodd" />
    </svg>
  );
}
