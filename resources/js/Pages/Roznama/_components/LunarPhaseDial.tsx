import { useEffect, useId, useRef, useState } from 'react';
import { cn } from '@/Lib/utils';
import { useColorScheme } from '@/Lib/theme';
import type { MoonState } from '../_lib/astronomy';
import { drawMoonToCanvas, loadMoonTexture, type MoonTextureData } from '../_lib/moonRenderer';

const CX = 110;
const CY = 110;
const R_MOON = 71;
const R_BEZEL = 94;
const R_OUTER = 104;

// Canvas diameter accounts for the 2.04 disk margin inside moonRenderer so the
// painted NASA sphere aligns pixel-for-pixel with the SVG limb at R_MOON.
const CANVAS_PCT = ((R_MOON * 2) / 220) * 1.02 * 100;

const TICKS = Array.from({ length: 60 }, (_, i) => i);

/**
 * Compute the SVG path of the sunlit hemisphere for a Northern-Hemisphere
 * observer (waxing lights the right limb, waning lights the left limb).
 * Used as the instant SSR / pre-decode fallback beneath the NASA LRO canvas.
 */
export function moonLitPath(cx: number, cy: number, r: number, phaseAngleRad: number): string | null {
  const cosP = Math.cos(phaseAngleRad);
  const illum = 0.5 * (1 - cosP);
  if (illum <= 0.003) return null;
  if (illum >= 0.997) {
    return `M ${cx} ${cy - r} A ${r} ${r} 0 1 1 ${cx} ${cy + r} A ${r} ${r} 0 1 1 ${cx} ${cy - r} Z`;
  }

  const waxing = phaseAngleRad < Math.PI;
  const rx = Math.max(0.05, Math.abs(cosP) * r);
  const topY = (cy - r).toFixed(2);
  const botY = (cy + r).toFixed(2);
  const rStr = r.toFixed(2);
  const rxStr = rx.toFixed(2);

  const limbSweep = waxing ? 1 : 0;
  const termSweep = waxing ? (cosP > 0 ? 0 : 1) : cosP > 0 ? 1 : 0;

  return `M ${cx} ${topY} A ${rStr} ${rStr} 0 0 ${limbSweep} ${cx} ${botY} A ${rxStr} ${rStr} 0 0 ${termSweep} ${cx} ${topY} Z`;
}

/** Clockwise SVG arc starting at 12 o'clock (top) spanning `fraction` of a full circle. */
function synodicProgressPath(cx: number, cy: number, r: number, fraction: number): string | null {
  const clamped = Math.max(0, Math.min(0.999, fraction));
  if (clamped < 0.006) return null;
  const startAngle = -Math.PI / 2;
  const endAngle = startAngle + clamped * Math.PI * 2;
  const x1 = cx + r * Math.cos(startAngle);
  const y1 = cy + r * Math.sin(startAngle);
  const x2 = cx + r * Math.cos(endAngle);
  const y2 = cy + r * Math.sin(endAngle);
  const largeArc = clamped > 0.5 ? 1 : 0;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

interface LunarPhaseDialProps {
  moon: MoonState;
  className?: string;
}

/**
 * Al-Madar NASA LRO Lunar Observatory:
 * Renders a physically shaded 3D Moon sphere using NASA SVS CGI Moon Kit
 * LROC/LOLA channel-packed albedo & crater normal maps (public domain),
 * optical libration, Lommel-Seeliger + Lambert regolith BRDF, and earthshine,
 * framed by a hairline 60-tick Al-Madar synodic bezel.
 */
export function LunarPhaseDial({ moon, className }: LunarPhaseDialProps) {
  const uid = useId().replace(/:/g, '');
  const haloGradId = `sz-halo-${uid}`;
  const darkMoonGradId = `sz-mdark-${uid}`;
  const litMoonGradId = `sz-mlit-${uid}`;
  const moonClipId = `sz-mclip-${uid}`;

  const scheme = useColorScheme();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [texture, setTexture] = useState<MoonTextureData | null>(null);
  const [painted, setPainted] = useState(false);

  useEffect(() => {
    let active = true;
    loadMoonTexture().then((tex) => {
      if (active && tex) setTexture(tex);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !texture) return;
    const ok = drawMoonToCanvas(canvas, texture, moon, 384, {
      normalStrength: 1.85,
      earthshine: scheme === 'dark' ? 0.062 : 0.078,
      shadowTint: scheme === 'dark' ? [0.06, 0.08, 0.16] : [0.08, 0.1, 0.18],
    });
    setPainted(ok);
  }, [
    texture,
    scheme,
    moon.sunDirection.x,
    moon.sunDirection.y,
    moon.sunDirection.z,
    moon.librationLonRad,
    moon.librationLatRad,
  ]);

  const litPath = moonLitPath(CX, CY, R_MOON, moon.phaseAngleRad);
  const progressArc = synodicProgressPath(CX, CY, R_BEZEL, moon.phase);

  const phaseAngle = -Math.PI / 2 + moon.phase * Math.PI * 2;
  const markerX = CX + R_BEZEL * Math.cos(phaseAngle);
  const markerY = CY + R_BEZEL * Math.sin(phaseAngle);

  const litFocalX = moon.isWaxing ? '64%' : '36%';
  const haloOpacity = scheme === 'dark' ? 0.07 + moon.illumination * 0.19 : 0.03 + moon.illumination * 0.06;

  return (
    <div className={cn('relative aspect-square w-full select-none', className)} aria-hidden="true">
      {/* Back SVG layer: phase-scaled lunar glow, 60-tick Al-Madar bezel, and SSR fallback disc */}
      <svg
        viewBox="0 0 220 220"
        focusable="false"
        className="h-full w-full overflow-visible"
      >
        <defs>
          <radialGradient id={haloGradId} cx="50%" cy="50%" r="50%">
            <stop offset="58%" stopColor="var(--sz-celestial-lunar-lit)" stopOpacity={haloOpacity.toFixed(2)} />
            <stop offset="100%" stopColor="var(--sz-celestial-lunar-lit)" stopOpacity="0" />
          </radialGradient>

          <radialGradient id={darkMoonGradId} cx="50%" cy="50%" r="58%">
            <stop offset="0%" stopColor="var(--sz-celestial-lunar-dark)" stopOpacity="0.94" />
            <stop offset="100%" stopColor="var(--sz-celestial-sky-deep)" stopOpacity="1" />
          </radialGradient>

          <radialGradient id={litMoonGradId} cx={litFocalX} cy="45%" r="64%">
            <stop offset="0%" stopColor="var(--sz-celestial-lunar-lit)" />
            <stop offset="100%" stopColor="var(--sz-celestial-lunar-maria)" stopOpacity="0.96" />
          </radialGradient>

          <clipPath id={moonClipId}>
            <circle cx={CX} cy={CY} r={R_MOON} />
          </clipPath>
        </defs>

        {/* Outer dashed architectural orbit */}
        <circle
          cx={CX}
          cy={CY}
          r={R_OUTER}
          fill="none"
          stroke="hsl(var(--sz-orbit))"
          strokeWidth="0.9"
          strokeDasharray="3 7"
          opacity="0.22"
        />

        {/* Precision bezel circle */}
        <circle
          cx={CX}
          cy={CY}
          r={R_BEZEL}
          fill="none"
          stroke="hsl(var(--sz-orbit))"
          strokeWidth="1.1"
          opacity="0.32"
        />

        {/* 60 watchmaker graduation ticks */}
        <g stroke="hsl(var(--sz-orbit))" strokeLinecap="round">
          {TICKS.map((idx) => {
            const deg = idx * 6;
            const isCardinal = idx % 15 === 0;
            const isMajor = idx % 5 === 0;
            const innerR = isCardinal ? R_BEZEL - 6 : isMajor ? R_BEZEL - 3.8 : R_BEZEL - 2.2;
            const outerR = isCardinal ? R_BEZEL + 4.5 : R_BEZEL + 1.5;
            return (
              <line
                key={idx}
                x1={CX}
                y1={CY - outerR}
                x2={CX}
                y2={CY - innerR}
                strokeWidth={isCardinal ? 1.45 : isMajor ? 0.95 : 0.6}
                opacity={isCardinal ? 0.65 : isMajor ? 0.36 : 0.18}
                transform={`rotate(${deg} ${CX} ${CY})`}
              />
            );
          })}
        </g>

        {/* Subtle cardinal principal phase indicators (New top, FQ right, Full bottom, LQ left) */}
        <g opacity="0.56">
          <circle cx={CX} cy={CY - R_OUTER} r="3" fill="hsl(var(--background))" stroke="hsl(var(--sz-orbit))" strokeWidth="1.05" />
          <circle cx={CX} cy={CY + R_OUTER} r="3" fill="hsl(var(--sz-orbit))" />
          <circle cx={CX + R_OUTER} cy={CY} r="3" fill="hsl(var(--background))" stroke="hsl(var(--sz-orbit))" strokeWidth="1" />
          <path d={`M ${CX + R_OUTER} ${CY - 3} A 3 3 0 0 1 ${CX + R_OUTER} ${CY + 3} Z`} fill="hsl(var(--sz-orbit))" />
          <circle cx={CX - R_OUTER} cy={CY} r="3" fill="hsl(var(--background))" stroke="hsl(var(--sz-orbit))" strokeWidth="1" />
          <path d={`M ${CX - R_OUTER} ${CY - 3} A 3 3 0 0 0 ${CX - R_OUTER} ${CY + 3} Z`} fill="hsl(var(--sz-orbit))" />
        </g>

        {/* Synodic cycle swept arc */}
        {progressArc && (
          <path
            d={progressArc}
            fill="none"
            stroke="hsl(var(--sz-node))"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.86"
          />
        )}

        {/* Phase-scaled lunar glow */}
        <circle cx={CX} cy={CY} r={R_MOON + 18} fill={`url(#${haloGradId})`} />

        {/* Subtle drop shadow ring on light scheme so the sculpted sphere floats cleanly */}
        <circle
          cx={CX}
          cy={CY}
          r={R_MOON + 0.6}
          fill="var(--sz-celestial-sky-deep)"
          opacity={scheme === 'dark' ? 0.5 : 0.88}
        />

        {/* Instant SSR / pre-texture vector Moon fallback */}
        {!painted && (
          <g clipPath={`url(#${moonClipId})`}>
            <circle cx={CX} cy={CY} r={R_MOON} fill={`url(#${darkMoonGradId})`} />
            {litPath && <path d={litPath} fill={`url(#${litMoonGradId})`} />}
          </g>
        )}

        {/* Al-Madar saffron orbital node marking current synodic position */}
        <g transform={`translate(${markerX.toFixed(2)} ${markerY.toFixed(2)})`}>
          <circle r="7.5" fill="hsl(var(--sz-node))" opacity="0.2" />
          <rect
            x="-3.6"
            y="-3.6"
            width="7.2"
            height="7.2"
            rx="2.1"
            fill="hsl(var(--sz-node))"
            stroke="hsl(var(--background))"
            strokeWidth="1.2"
          />
        </g>
      </svg>

      {/* Photorealistic NASA LRO 3D Moon canvas aligned cleanly to the SVG limb */}
      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
        <canvas
          ref={canvasRef}
          className={cn(
            'rounded-full transition-opacity duration-300',
            painted ? 'opacity-100' : 'opacity-0',
          )}
          style={{
            width: `${CANVAS_PCT.toFixed(3)}%`,
            height: `${CANVAS_PCT.toFixed(3)}%`,
          }}
        />
      </div>
    </div>
  );
}
