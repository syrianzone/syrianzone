import React from 'react';
import type { City } from '../../_lib/microbus/cities';

/** The line of the bus. */
export const Way = ({ city: { from, to } }: { city: City }): React.ReactElement => (
  <span className="sz-bus__line">
    {from} <i aria-hidden="true">←</i> {to}
  </span>
);
