import React from 'react';
import { MADAR_DISPLAY_FONT, MADAR_DISPLAY_WEIGHT } from '@/Components/share/BrandShareFrame';
import { SIZE, type Tile } from '../../_lib/engine2048';
import { digitSize, soapOf } from '../../_lib/palette2048';

const BAR = 21.55;
const STEP = 23.75;
const at = (index: number): number => 3.6 + index * STEP;

/** The tray as it was left, for a picture to send. */
export default function SoapPicture({ tiles, size }: { tiles: Tile[]; size: number }): React.ReactElement {
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} style={{ direction: 'ltr' }} aria-hidden="true">
      <rect width="100" height="100" rx="6" fill="#6b4526" />
      {Array.from({ length: SIZE * SIZE }, (_, i) => (
        <rect key={i} x={at(i % SIZE)} y={at(Math.floor(i / SIZE))} width={BAR} height={BAR} rx="3" fill="#412812" />
      ))}
      {tiles.map(({ id, value, row, col }) => {
        const { bar, ink } = soapOf(value);
        return (
          <g key={id}>
            <rect x={at(col)} y={at(row)} width={BAR} height={BAR} rx="3" fill={`hsl(${bar})`} />
            <rect x={at(col)} y={at(row) + BAR - 1.6} width={BAR} height="1.6" rx="0.8" fill="#000" opacity="0.22" />
            <text
              x={at(col) + BAR / 2}
              y={at(row) + BAR / 2 + digitSize(value) * 0.35}
              fontSize={digitSize(value)}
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
