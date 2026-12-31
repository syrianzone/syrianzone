import React, { useEffect, useRef } from 'react';
import { CITIES } from '../../_lib/microbus/cities';
import { lightOf } from '../../_lib/microbus/light';
import type { View } from '../../_lib/microbus/scene';
import { postcard } from '../../_lib/microbus/street';
import { cn } from '@/Lib/utils';
import { Way } from './Way';

const WIDTH = 260;
const HEIGHT = 130;

/** The next city, its line and its fare. */
export function CityCard({ city: index, leaving }: NonNullable<View['card']>): React.ReactElement {
  const picture = useRef<HTMLCanvasElement>(null);
  const city = CITIES[index];
  useEffect(() => {
    const c = picture.current!.getContext('2d')!;
    c.setTransform(2, 0, 0, 2, 0, 0);
    postcard(c, city, lightOf(city), WIDTH, HEIGHT);
  }, [city]);
  return (
    <div className={cn('sz-bus__card', leaving && 'sz-bus__card--leaving')}>
      <canvas ref={picture} width={WIDTH * 2} height={HEIGHT * 2} />
      <h2>{city.name}</h2>
      <Way city={city} />
      <p className="sz-bus__fare">
        <span>الأجرة</span>
        <b>{city.fare}</b>
      </p>
    </div>
  );
}
