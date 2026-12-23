import { memo, useMemo } from 'react';
import { isLatency, networkOf, type TelecomMeasure } from '@/Domain/atlas/telecom/measures';
import { ATLAS_MAP } from '../../_lib/geometry';
import type { TelecomDots } from './useDots';

/** The dots' widths in drawing units (about a kilometre each), from a few tests to hundreds. */
export const DOT_SIZES = [2.6, 3.4, 4.4, 5.6, 7];

// Spelled out in full so Tailwind generates every class.
const STROKES = ['stroke-atlas-speed-1', 'stroke-atlas-speed-2', 'stroke-atlas-speed-3', 'stroke-atlas-speed-4', 'stroke-atlas-speed-5'];

/**
 * Where people ran a test, coloured by what they measured. Each colour and
 * size is one path of zero-length strokes with round ends, so eight thousand
 * dots are at most 25 elements. The largest are drawn first, under the rest.
 * Dots grow with the focus zoom, but slower than it, so towns come apart.
 */
export const Dots = memo(function Dots({ dots, measure, zoom, focused }: { dots: TelecomDots; measure: TelecomMeasure; zoom: number; focused: string | null }) {
  const paths = useMemo(() => {
    const flat = dots[networkOf(measure)];
    const latency = isLatency(measure);
    const byKey = new Map<number, string[]>();
    for (let i = 0; i < flat.length; i += 3) {
      const code = flat[i + 2];
      const size = Math.floor(code / 25);
      // A long wait is the slow end of the ramp.
      const step = latency ? 4 - (code % 5) : Math.floor(code / 5) % 5;
      const key = size * 5 + step;
      const path = byKey.get(key) ?? [];
      if (path.length === 0) byKey.set(key, path);
      path.push(`M${flat[i] / 10} ${flat[i + 1] / 10}h0`);
    }
    return [...byKey].sort(([a], [b]) => b - a).map(([key, path]) => ({ key, d: path.join(''), width: DOT_SIZES[Math.floor(key / 5)], stroke: STROKES[key % 5] }));
  }, [dots, measure]);

  return (
    <g fill="none" strokeLinecap="round">
      {paths.map((path) => (
        <path key={path.key} d={path.d} strokeWidth={path.width / zoom ** 0.4} className={path.stroke} />
      ))}
      {/* A focused governorate's neighbours step back under a veil of the card. */}
      {focused !== null && ATLAS_MAP.governorates.filter((shape) => shape.id !== focused).map((shape) => <path key={shape.id} d={shape.d} className="fill-card/75" />)}
    </g>
  );
});
