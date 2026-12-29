import React from 'react';

/** The street behind whoever stands at the counter: roofs with their tanks and solar panels. */
export function Street(): React.ReactElement {
  return (
    <svg className="sz-sin__street" viewBox="0 0 400 120" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <g className="sz-sin__far">
        <path d="M0 120V62h38V44h42v24h30V36h52v30h36V50h40v20h34V40h48v28h32V54h48v66z" />
        <path d="M122 36l8-9h26l-8 9zM292 40l8-9h26l-8 9z" />
      </g>
      <g className="sz-sin__near">
        <path d="M0 120V84h54V70h60v18h44V76h56v14h50V72h62v16h34v-8h40v40z" />
        <rect x="66" y="58" width="18" height="12" rx="3" />
        <rect x="282" y="60" width="18" height="12" rx="3" />
        <path d="M174 76l8-10h26l-8 10z" />
      </g>
      <g className="sz-sin__lights">
        {[18, 34, 70, 88, 104, 172, 190, 276, 296, 314, 372].map((x, i) => (
          <rect key={x} x={x} y={i % 3 === 0 ? 92 : 84} width="6" height="8" rx="1.4" />
        ))}
      </g>
    </svg>
  );
}
