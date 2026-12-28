import React, { useEffect, useRef } from 'react';
import type { City } from '../../_lib/microbus/cities';
import { everyFrame } from '../../_lib/microbus/frames';
import { Painter } from '../../_lib/microbus/painter';
import { prefersStill } from '../../_lib/cardFlight';

interface StreetProps {
  city: City;
  /** Where the sky ends, as a share of the height. */
  horizon: number;
}

/** The street of a city going by, behind the screens before and after a ride. */
export function Street({ city, horizon }: StreetProps): React.ReactElement {
  const canvas = useRef<HTMLCanvasElement>(null);
  const seen = useRef(city);
  useEffect(() => {
    seen.current = city;
  }, [city]);
  useEffect(() => {
    const street = canvas.current!;
    const painter = new Painter(street, {});
    const observer = new ResizeObserver(([{ contentRect: { width, height } }]) => painter.size(width, height, { horizon }));
    observer.observe(street.parentElement!);
    const stop = everyFrame((dt) => {
      const still = prefersStill();
      painter.draw({ city: seen.current, dt: still ? 0 : dt, speed: still ? 0 : 0.4 });
    });
    return () => {
      stop();
      observer.disconnect();
    };
  }, [horizon]);
  return <canvas ref={canvas} className="sz-bus__canvas" aria-hidden="true" />;
}
