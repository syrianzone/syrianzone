import React from 'react';
import { MADAR_DISPLAY_FONT, MADAR_DISPLAY_WEIGHT } from '@/Components/share/BrandShareFrame';
import { TRAYS, type Tile } from '../../_lib/engine2048';
import type { Level } from '../../_lib/levels';
import { digitSize, soapOf } from '../../_lib/palette2048';

const RIM = 3.6;
const GAP = 2.2;
/** A bar in a tray of four, which the numbers are measured for. */
const USUAL = 21.55;

/** The tray as it was left, for a picture to send. */
export default function SoapPicture({ tiles, size, level = 'medium' }: { tiles: Tile[]; size: number; level?: Level }): React.ReactElement {
  const { size: side, stone } = TRAYS[level];
  const bar = (100 - 2 * RIM - (side - 1) * GAP) / side;
  const at = (index: number): number => RIM + index * (bar + GAP);
  const digit = (value: number): number => (digitSize(value) * bar) / USUAL;
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} style={{ direction: 'ltr' }} aria-hidden="true">
      <rect width="100" height="100" rx="6" fill="#6b4526" />
      {Array.from({ length: side * side }, (_, i) => (
        <rect key={i} x={at(i % side)} y={at(Math.floor(i / side))} width={bar} height={bar} rx="3" fill={i === stone ? '#7d8162' : '#412812'} />
      ))}
      {tiles.map(({ id, value, row, col }) => {
        const { bar: soap, ink } = soapOf(value);
        return (
          <g key={id}>
            <rect x={at(col)} y={at(row)} width={bar} height={bar} rx="3" fill={`hsl(${soap})`} />
            <rect x={at(col)} y={at(row) + bar - 1.6} width={bar} height="1.6" rx="0.8" fill="#000" opacity="0.22" />
            <text
              x={at(col) + bar / 2}
              y={at(row) + bar / 2 + digit(value) * 0.35}
              fontSize={digit(value)}
              textAnchor="middle"
              fill={`hsl(${ink})`}
              style={{ fontFamily: MADAR_DISPLAY_FONT, fontWeight: MADAR_DISPLAY_WEIGHT }}
            >
              {value}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
