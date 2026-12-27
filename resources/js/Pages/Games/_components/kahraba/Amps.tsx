import React from 'react';
import { THINGS, type ThingId } from '../../_lib/kahraba/things';

/** A small bolt, for amps. */
export const Bolt = (): React.ReactElement => (
  <svg viewBox="0 0 12 16" aria-hidden="true" className="sz-kah__bolt">
    <path fill="currentColor" d="M7.4 0L.8 9.2h4L3.9 16l7.3-9.8H6.9z" />
  </svg>
);

/** What a thing draws from our breaker. The lift draws nothing from it: it goes up. */
export function Amps({ id }: { id: ThingId }): React.ReactElement {
  const { amps } = THINGS[id];
  return (
    <b aria-hidden="true">
      {amps > 0 ? (
        <>
          <Bolt />
          {amps}
        </>
      ) : (
        <svg viewBox="0 0 14 16" className="sz-kah__bolt">
          <path fill="currentColor" d="M7 1l6.4 7.4H9.4V15H4.6V8.4H.6z" />
        </svg>
      )}
    </b>
  );
}
