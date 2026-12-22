import { useId } from 'react';
import { cn } from '@/Lib/utils';
import type { PrayerKey } from '@/Domain/prayer/methods';
import {
  formatClockHHMM,
  formatDaylightDeltaAr,
  formatHoursMinutesAr,
  type DaylightTimeline,
} from '../_lib/astronomy';

const W = 560;
const H = 98;
const PAD_X = 14;
const SPAN_X = W - PAD_X * 2;
const HORIZON_Y = 64;
const DAY_AMP = 46;   // peak height above horizon (y = 18)
const NIGHT_AMP = 21; // trough depth below horizon (y = 85)

/**
 * Pure cosine solar-elevation wave calibrated so the curve crosses the horizon
 * (`y = HORIZON_Y`) at the exact minute of `sunriseHours` and `maghribHours`.
 */
export function solarElevationNorm(hour: number, sunriseHours: number, maghribHours: number): number {
  const noon = (sunriseHours + maghribHours) / 2;
  const halfDay = Math.max(1, Math.min(11, (maghribHours - sunriseHours) / 2));
  const cosH = Math.cos(((hour - noon) / 12) * Math.PI);
  const cosH0 = Math.cos((halfDay / 12) * Math.PI);
  if (cosH >= cosH0) {
    return (cosH - cosH0) / Math.max(0.05, 1 - cosH0); // [0, +1] above horizon
  }
  return -((cosH0 - cosH) / Math.max(0.05, 1 + cosH0)); // [-1, 0) below horizon
}

function pointAtHour(hour: number, sunriseHours: number, maghribHours: number) {
  const x = PAD_X + (Math.max(0, Math.min(24, hour)) / 24) * SPAN_X;
  const norm = solarElevationNorm(hour, sunriseHours, maghribHours);
  const y = norm >= 0 ? HORIZON_Y - norm * DAY_AMP : HORIZON_Y - norm * NIGHT_AMP;
  return { x, y, norm };
}

function buildCurvePath(
  startHour: number,
  endHour: number,
  sunriseHours: number,
  maghribHours: number,
  steps: number,
): string {
  const pts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const h = startHour + ((endHour - startHour) * i) / steps;
    const { x, y } = pointAtHour(h, sunriseHours, maghribHours);
    pts.push(`${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

interface DaylightHorizonBarProps {
  timeline: DaylightTimeline;
  showLiveMarker: boolean;
  highlightedPrayerKey?: PrayerKey | null;
  className?: string;
}

/**
 * Frameless editorial Solar Horizon Arch (قوس الأفق والنهار):
 * Draws the day's real solar elevation arc crossing the horizon at Sunrise and
 * Maghrib, with live sun/night position, twilight shoulders, and classic Syrian
 * Roznama daylight/night metrics — with no container box around it.
 */
export function DaylightHorizonBar({
  timeline,
  showLiveMarker,
  highlightedPrayerKey = null,
  className,
}: DaylightHorizonBarProps) {
  const uid = useId().replace(/:/g, '');
  const dayFillId = `sz-dayfill-${uid}`;

  const { sunriseHours, maghribHours, localClockHours, isDaytime } = timeline;

  const nightLeftPath = buildCurvePath(0, sunriseHours, sunriseHours, maghribHours, 24);
  const dayArchPath = buildCurvePath(sunriseHours, maghribHours, sunriseHours, maghribHours, 48);
  const nightRightPath = buildCurvePath(maghribHours, 24, sunriseHours, maghribHours, 24);

  const sunrisePt = pointAtHour(sunriseHours, sunriseHours, maghribHours);
  const sunsetPt = pointAtHour(maghribHours, sunriseHours, maghribHours);
  const nowPt = pointAtHour(localClockHours, sunriseHours, maghribHours);

  const dayFillPath = `${dayArchPath} L ${sunsetPt.x.toFixed(1)} ${HORIZON_Y} L ${sunrisePt.x.toFixed(1)} ${HORIZON_Y} Z`;

  const dawnX = pointAtHour(timeline.fajrHours ?? Math.max(0, sunriseHours - 1.1), sunriseHours, maghribHours).x;
  const duskX = pointAtHour(timeline.ishaHours ?? Math.min(24, maghribHours + 1.1), sunriseHours, maghribHours).x;

  const prayerTicks: Array<{ key: PrayerKey; hours: number; label: string }> = [];
  if (timeline.fajrHours !== null) prayerTicks.push({ key: 'Fajr', hours: timeline.fajrHours, label: 'الفجر' });
  prayerTicks.push({ key: 'Sunrise', hours: sunriseHours, label: 'الشروق' });
  if (timeline.dhuhrHours !== null) prayerTicks.push({ key: 'Dhuhr', hours: timeline.dhuhrHours, label: 'الظهر' });
  if (timeline.asrHours !== null) prayerTicks.push({ key: 'Asr', hours: timeline.asrHours, label: 'العصر' });
  prayerTicks.push({ key: 'Maghrib', hours: maghribHours, label: 'المغرب' });
  if (timeline.ishaHours !== null) prayerTicks.push({ key: 'Isha', hours: timeline.ishaHours, label: 'العشاء' });

  const deltaLabel = formatDaylightDeltaAr(timeline.daylightDeltaSeconds);
  const daylightPct = Math.round(timeline.daylightRatio * 100);

  const liveHorizonCue = showLiveMarker
    ? isDaytime && timeline.minutesUntilSunset !== null
      ? `متبقٍ للغروب ${formatHoursMinutesAr(timeline.minutesUntilSunset)}`
      : timeline.minutesUntilSunrise !== null
        ? `متبقٍ للشروق ${formatHoursMinutesAr(timeline.minutesUntilSunrise)}`
        : null
    : null;

  return (
    <div className={cn(className)}>
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 font-semibold text-foreground">
          <span
            aria-hidden="true"
            className="inline-block size-2 rounded-full"
            style={{
              backgroundColor: isDaytime ? 'var(--sz-celestial-day)' : 'var(--sz-celestial-night)',
            }}
          />
          <span>
            {showLiveMarker ? `الأفق الآن: ${timeline.skyPhaseAr}` : 'قوس الأفق والنهار'}
          </span>
        </div>
        {liveHorizonCue && (
          <span className="font-mono text-xs font-semibold text-muted-foreground tabular-nums">
            {liveHorizonCue}
          </span>
        )}
      </div>

      {/* Frameless 24-hour Solar Elevation Horizon Curve */}
      <svg
        viewBox={`0 0 ${W} ${H}`}
        aria-hidden="true"
        focusable="false"
        className="mt-2 h-24 w-full overflow-visible sm:h-[6.5rem]"
      >
        <defs>
          <linearGradient id={dayFillId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--sz-celestial-day)" stopOpacity="0.26" />
            <stop offset="100%" stopColor="var(--sz-celestial-day)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Soft twilight glow bands along the horizon (Fajr -> Sunrise & Maghrib -> Isha) */}
        <line
          x1={dawnX}
          y1={HORIZON_Y}
          x2={sunrisePt.x}
          y2={HORIZON_Y}
          stroke="var(--sz-celestial-day)"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.32"
        />
        <line
          x1={sunsetPt.x}
          y1={HORIZON_Y}
          x2={duskX}
          y2={HORIZON_Y}
          stroke="var(--sz-celestial-day)"
          strokeWidth="3"
          strokeLinecap="round"
          opacity="0.32"
        />

        {/* Crisp horizontal horizon line */}
        <line
          x1={PAD_X}
          y1={HORIZON_Y}
          x2={W - PAD_X}
          y2={HORIZON_Y}
          stroke="hsl(var(--border))"
          strokeWidth="1.2"
        />

        {/* Warm daylight dome fill */}
        <path d={dayFillPath} fill={`url(#${dayFillId})`} />

        {/* Nocturnal curve segments (below horizon) */}
        <path
          d={nightLeftPath}
          fill="none"
          stroke="var(--sz-celestial-night)"
          strokeWidth="1.5"
          strokeDasharray="3 4"
          opacity="0.52"
        />
        <path
          d={nightRightPath}
          fill="none"
          stroke="var(--sz-celestial-night)"
          strokeWidth="1.5"
          strokeDasharray="3 4"
          opacity="0.52"
        />

        {/* Daylight solar arch (above horizon) */}
        <path
          d={dayArchPath}
          fill="none"
          stroke="var(--sz-celestial-day)"
          strokeWidth="2.4"
          strokeLinecap="round"
        />

        {/* Subtle horizon markers for prayer anchors (intensify on prayer row hover) */}
        {prayerTicks.map((tick) => {
          const pt = pointAtHour(tick.hours, sunriseHours, maghribHours);
          const isBoundary = tick.key === 'Sunrise' || tick.key === 'Maghrib';
          const isHovered = highlightedPrayerKey === tick.key;
          return (
            <g key={tick.key}>
              {isHovered && (
                <line
                  x1={pt.x}
                  y1={pt.y}
                  x2={pt.x}
                  y2={HORIZON_Y}
                  stroke="var(--sz-celestial-day)"
                  strokeWidth="1.2"
                  strokeDasharray="2 2"
                  opacity="0.8"
                />
              )}
              <circle
                cx={pt.x}
                cy={isBoundary ? HORIZON_Y : pt.y}
                r={isHovered ? 4.5 : isBoundary ? 3.2 : 2.1}
                fill={
                  isBoundary || pt.norm >= 0
                    ? 'var(--sz-celestial-day)'
                    : 'var(--sz-celestial-night)'
                }
                stroke="hsl(var(--background))"
                strokeWidth={isHovered ? 1.6 : 1.1}
                opacity={isHovered ? 1 : isBoundary ? 0.95 : 0.65}
              />
            </g>
          );
        })}

        {/* Sunrise & Sunset subtle timestamps along the horizon */}
        <g
          fill="hsl(var(--muted-foreground))"
          className="font-mono text-[10px] font-semibold tabular-nums"
          textAnchor="middle"
          style={{ direction: 'ltr', unicodeBidi: 'isolate' }}
        >
          <text x={sunrisePt.x.toFixed(1)} y={HORIZON_Y + 16}>
            {formatClockHHMM(sunriseHours)}
          </text>
          <text x={sunsetPt.x.toFixed(1)} y={HORIZON_Y + 16}>
            {formatClockHHMM(maghribHours)}
          </text>
        </g>

        {/* Live current Sun / Night position riding the astronomical elevation curve */}
        {showLiveMarker && (
          <g>
            <line
              x1={nowPt.x}
              y1={nowPt.y}
              x2={nowPt.x}
              y2={HORIZON_Y}
              stroke={isDaytime ? 'var(--sz-celestial-day)' : 'var(--sz-celestial-night)'}
              strokeWidth="1.15"
              strokeDasharray="2 3"
              opacity="0.55"
            />
            <circle
              cx={nowPt.x}
              cy={nowPt.y}
              r="10.5"
              fill={isDaytime ? 'var(--sz-celestial-day)' : 'var(--sz-celestial-night)'}
              opacity="0.18"
            />
            <circle
              cx={nowPt.x}
              cy={nowPt.y}
              r="5.2"
              fill={isDaytime ? 'var(--sz-celestial-day)' : 'var(--sz-celestial-night)'}
              stroke="hsl(var(--background))"
              strokeWidth="2"
            />
          </g>
        )}
      </svg>

      {/* Frameless classic Syrian Roznama daylight / night summary row */}
      <div className="mt-1 grid grid-cols-2 gap-x-6 gap-y-2.5 border-t border-border/50 pt-3 text-xs sm:grid-cols-4">
        <div className="min-w-0">
          <div className="text-[11px] text-muted-foreground">طول النهار ({daylightPct}%)</div>
          <div className="mt-0.5 font-mono font-bold text-foreground tabular-nums">
            {formatHoursMinutesAr(timeline.daylightMinutes)}
          </div>
          {deltaLabel && (
            <div className="mt-0.5 text-[11px] text-muted-foreground">{deltaLabel}</div>
          )}
        </div>
        <div className="min-w-0">
          <div className="text-[11px] text-muted-foreground">طول الليل</div>
          <div className="mt-0.5 font-mono font-bold text-foreground tabular-nums">
            {formatHoursMinutesAr(timeline.nightMinutes)}
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-[11px] text-muted-foreground">الشروق</div>
          <div className="mt-0.5 font-mono font-bold text-foreground tabular-nums">
            <span dir="ltr" translate="no" className="inline-block">
              {formatClockHHMM(sunriseHours)}
            </span>
          </div>
        </div>
        <div className="min-w-0">
          <div className="text-[11px] text-muted-foreground">الغروب</div>
          <div className="mt-0.5 font-mono font-bold text-foreground tabular-nums">
            <span dir="ltr" translate="no" className="inline-block">
              {formatClockHHMM(maghribHours)}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
