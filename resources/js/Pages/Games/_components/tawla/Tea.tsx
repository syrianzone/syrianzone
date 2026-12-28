import React, { useId } from 'react';

const GLASS = 'M5 3h14c-.6 5.4-2.2 7.6-2.2 11.2S19 20 18.6 24c-.3 2.6-1.6 4-3.4 4H8.8c-1.8 0-3.1-1.4-3.4-4C5 20 7.2 17.8 7.2 14.2S5.6 8.4 5 3z';

/** A glass of tea on its saucer; an empty one waits for whoever loses. */
export function Tea({ full }: { full: boolean }): React.ReactElement {
  const id = useId();
  return (
    <svg className={full ? 'sz-tea-glass sz-tea-glass--full' : 'sz-tea-glass'} viewBox="0 0 24 34" aria-hidden="true">
      <clipPath id={id}>
        <path d={GLASS} />
      </clipPath>
      <ellipse className="sz-tea-glass__saucer" cx="12" cy="29.4" rx="11.4" ry="3.6" />
      <g clipPath={`url(#${id})`}>
        <rect className="sz-tea-glass__tea" x="2" y="8.5" width="20" height="21" />
        <path fill="#fff" opacity=".3" d="M7.6 3h2.2v26H8.4z" />
      </g>
      <path className="sz-tea-glass__rim" d={GLASS} />
    </svg>
  );
}

/** The tea a side has won, of the three that end the match. */
export function Glasses({ won, of }: { won: number; of: number }): React.ReactElement {
  return (
    <span className="sz-tea-glasses" aria-hidden="true">
      {Array.from({ length: of }, (_, i) => (
        <Tea key={i} full={i < won} />
      ))}
    </span>
  );
}
