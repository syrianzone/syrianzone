import { memo } from 'react';
import { cn } from '@/Lib/utils';
import KaabaIcon from './KaabaIcon';

const ticks = Array.from({ length: 36 }, (_, index) => index * 10);
const STATIC_TICKS = (
  <g className="stroke-muted-foreground">
    {ticks.map((angle) => (
      <line key={angle} x1="136" x2="136" y1="21" y2={angle % 90 === 0 ? 34 : 27}
        strokeWidth={angle % 90 === 0 ? 2 : 1} transform={`rotate(${angle} 136 136)`} />
    ))}
  </g>
);
const ARC_RADIUS = 44;
const WAVE_RADII = [130, 138, 146] as const;
const WAVE_OPACITY = ['opacity-85', 'opacity-55', 'opacity-30'] as const;

const cardinals = [
  { label: 'ش', x: 136, y: -1, north: true },
  { label: 'ق', x: 273, y: 136, north: false },
  { label: 'ج', x: 136, y: 274, north: false },
  { label: 'غ', x: -1, y: 136, north: false },
] as const;

function arcPath(radius: number, startDeg: number, endDeg: number): string {
  const startRad = (startDeg * Math.PI) / 180;
  const endRad = (endDeg * Math.PI) / 180;
  const x1 = 136 + radius * Math.sin(startRad);
  const y1 = 136 - radius * Math.cos(startRad);
  const x2 = 136 + radius * Math.sin(endRad);
  const y2 = 136 - radius * Math.cos(endRad);
  const largeArc = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

function northArcPath(degrees: number): string | null {
  const normalized = ((degrees % 360) + 360) % 360;
  if (normalized < 2 || normalized > 358) return null;
  return arcPath(ARC_RADIUS, 0, normalized);
}

interface QiblaDialProps {
  turn?: number;
  aligned: boolean;
  mode?: 'live' | 'static';
  className?: string;
}

function QiblaDial({ turn, aligned, mode = 'live', className }: QiblaDialProps) {
  const isStatic = mode === 'static' && turn !== undefined;
  const isLive = mode === 'live' && turn !== undefined;
  const approaching = isLive && !aligned && Math.abs(turn) <= 18;
  const turnSide = isLive && !aligned && Math.abs(turn) > 5 ? (turn > 0 ? 'right' : 'left') : null;
  const arcPathValue = isStatic ? northArcPath(turn) : null;

  return (
    <svg viewBox="-16 -16 304 304" aria-hidden="true" className={cn('mx-auto aspect-square w-full max-w-72 overflow-visible', className)}>
      <circle cx="136" cy="136" r="122"
        className={cn(
          'fill-background stroke-border transition-colors duration-300',
          approaching && 'stroke-primary/50',
          aligned && 'stroke-success',
        )}
        strokeWidth="2" />
      {aligned && (
        <circle cx="136" cy="136" r="122"
          className="fill-none stroke-success/60 motion-safe:animate-ping"
          style={{ transformOrigin: '136px 136px', animationDuration: '1.8s' }}
          strokeWidth="2.5" />
      )}
      <circle cx="136" cy="136" r="93"
        className={cn(
          'fill-none stroke-border transition-colors duration-300',
          approaching && 'fill-primary/5 stroke-primary/35',
          aligned && 'fill-success/10 stroke-success/55',
        )} />
      {isLive && (
        <path d={arcPath(122, -8, 8)} fill="none" strokeWidth="4" strokeLinecap="round"
          className={cn(
            'transition-colors duration-300',
            aligned ? 'stroke-success' : approaching ? 'stroke-primary' : 'stroke-primary/35',
          )} />
      )}
      {turnSide && (
        <g>
          {WAVE_RADII.map((radius, index) => (
            <path
              key={radius}
              d={turnSide === 'right' ? arcPath(radius, 68, 112) : arcPath(radius, 248, 292)}
              fill="none"
              strokeWidth="2.5"
              strokeLinecap="round"
              className={cn('stroke-primary motion-safe:animate-pulse', WAVE_OPACITY[index])}
              style={{ animationDelay: `${index * 200}ms`, animationDuration: '1.1s' }}
            />
          ))}
        </g>
      )}
      {STATIC_TICKS}
      {isStatic ? (
        <>
          <g className="text-[12px] font-semibold select-none">
            {cardinals.map(({ label, x, y, north }) => (
              <text key={label} x={x} y={y} textAnchor="middle" dominantBaseline="central"
                className={north ? 'fill-primary font-bold' : 'fill-muted-foreground'}>
                {label}
              </text>
            ))}
          </g>
          <line x1="136" y1="136" x2="136" y2="38" strokeWidth="1.5" strokeDasharray="3 4" className="stroke-muted-foreground/45" />
          {arcPathValue && (
            <path d={arcPathValue} fill="none" strokeWidth="2" strokeLinecap="round" className="stroke-primary/45" />
          )}
        </>
      ) : (
        <path d="m130 7 6 9 6-9Z" className={cn('transition-colors duration-300', aligned ? 'fill-success' : 'fill-primary')} />
      )}
      {turn !== undefined && (
        <g transform={`rotate(${turn} 136 136)`} className={cn('transition-colors duration-300', aligned ? 'stroke-success' : 'stroke-primary')}>
          <path d="M136 126V72" strokeWidth="2" strokeLinecap="round" />
          <circle cx="136" cy="136" r="4" className="fill-background" strokeWidth="2" />
        </g>
      )}
      <g transform={turn === undefined
        ? 'translate(136 136)'
        : `rotate(${turn} 136 136) translate(136 57) rotate(${-turn})`}>
        {aligned && (
          <circle r="28" className="fill-success/20 motion-safe:animate-ping" style={{ animationDuration: '1.4s' }} />
        )}
        <circle r={aligned ? 25 : 23} className={cn('transition-all duration-300', aligned ? 'fill-success' : 'fill-primary')} />
        <KaabaIcon />
      </g>
    </svg>
  );
}

export default memo(QiblaDial);
