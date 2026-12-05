import React, { forwardRef } from 'react';
import BdiText from '@/Components/BdiText';
import BrandShareFrame, {
  MADAR_DISPLAY_FONT,
  MADAR_DISPLAY_WEIGHT,
} from '@/Components/share/BrandShareFrame';

export type AmanScoreTileState = 'pass' | 'fail' | 'pending';

export interface AmanScoreTile {
  id: string;
  state: AmanScoreTileState;
}

export interface AmanScoreMetric {
  label: string;
  value: string;
  note: string;
}

export interface AmanScoreShield {
  label: string;
  value: number;
}

export interface AmanScoreShareCardProps {
  /** DOM id for isolated PNG export capture. */
  canvasId?: string;
  themeKey: string;
  format?: 'story' | 'square';
  moduleLabel: string;
  shareUrl: string;
  footerLabel?: string;
  eyebrow: string;
  score: number;
  total: number;
  rankTitle: string;
  rankSubtitle: string;
  tiles: readonly AmanScoreTile[];
  passLegend: string;
  missLegend?: string;
  missVariant?: 'fail' | 'pending';
  shields?: readonly AmanScoreShield[];
  metrics: readonly [AmanScoreMetric, AmanScoreMetric] | readonly [AmanScoreMetric];
}

function TileGlyph({
  state,
  color,
  size,
}: {
  state: AmanScoreTileState;
  color: string;
  size: number;
}) {
  if (state === 'pass') {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M3.2 8.4L6.4 11.6L12.8 4.6"
          stroke={color}
          strokeWidth="2.3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (state === 'fail') {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
        <path
          d="M4.2 4.2L11.8 11.8M11.8 4.2L4.2 11.8"
          stroke={color}
          strokeWidth="2.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="8" r="2.2" fill={color} />
    </svg>
  );
}

function computeTileLayout(
  count: number,
  isStory: boolean,
): { cols: number; tileHeight: number; gap: number; iconSize: number; radius: number } {
  if (count <= 4) {
    return { cols: Math.max(1, count), tileHeight: 42, gap: 10, iconSize: 18, radius: 11 };
  }
  if (count <= 8) {
    return isStory
      ? { cols: 4, tileHeight: 42, gap: 8, iconSize: 17, radius: 11 }
      : { cols: count, tileHeight: 36, gap: 7, iconSize: 15, radius: 9 };
  }
  if (count <= 12) {
    return isStory
      ? { cols: 6, tileHeight: 36, gap: 7, iconSize: 15, radius: 9 }
      : { cols: count, tileHeight: 28, gap: 5, iconSize: 13, radius: 7 };
  }
  if (count <= 20) {
    return isStory
      ? { cols: 10, tileHeight: 26, gap: 5, iconSize: 12, radius: 7 }
      : { cols: 10, tileHeight: 26, gap: 5, iconSize: 12, radius: 7 };
  }
  return isStory
    ? { cols: 7, tileHeight: 34, gap: 7, iconSize: 14, radius: 8 }
    : { cols: 7, tileHeight: 26, gap: 5, iconSize: 12, radius: 7 };
}

/**
 * Result share card for Aman scored tests (9:16 story `360×640` or true 1:1
 * square `440×440`) in the Al-Madar visual language:
 * - Beiruti score & rank header with proper bidi isolation
 * - full-width Al-Madar node tiles with crisp inline SVG check/cross glyphs
 * - optional 3-shield meter bar strip (Simulator)
 * - two hairline-separated context metrics at the bottom.
 */
const AmanScoreShareCard = forwardRef<HTMLDivElement, AmanScoreShareCardProps>(
  function AmanScoreShareCard(
    {
      canvasId = 'aman-score-card-canvas',
      themeKey,
      format = 'story',
      moduleLabel,
      shareUrl,
      footerLabel = 'اختبر جاهزيتك الرقمية',
      eyebrow,
      score,
      total,
      rankTitle,
      rankSubtitle,
      tiles,
      passLegend,
      missLegend,
      missVariant = 'fail',
      shields,
      metrics,
    },
    ref,
  ) {
    const isStory = format === 'story';
    const pct = total > 0 ? Math.round((score / total) * 100) : 0;
    const layout = computeTileLayout(tiles.length, isStory);
    const hasShields = Boolean(shields && shields.length > 0);

    return (
      <BrandShareFrame
        ref={ref}
        id={canvasId}
        themeId={themeKey}
        moduleLabel={moduleLabel}
        shareUrl={shareUrl}
        footerLabel={footerLabel}
        format={format}
      >
        {(tokens) => {
          const pctTone =
            pct >= 75 ? tokens.success : pct >= 50 ? tokens.warning : tokens.destructive;

          return (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                justifyContent: isStory ? 'space-between' : 'space-between',
                gap: isStory ? (hasShields ? 16 : 22) : hasShields ? 10 : 12,
                flex: '1 1 auto',
              }}
            >
              {/* Score & Rank */}
              {isStory ? (
                <div style={{ paddingTop: 4 }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, color: tokens.primary }}>
                    {eyebrow}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 4 }}>
                    <span
                      dir="ltr"
                      style={{
                        fontFamily: MADAR_DISPLAY_FONT,
                        fontWeight: MADAR_DISPLAY_WEIGHT,
                        fontSize: hasShields ? 72 : 82,
                        lineHeight: 0.96,
                        color: tokens.ink,
                      }}
                    >
                      {score}
                      <span style={{ fontSize: hasShields ? 30 : 34, color: tokens.muted }}>
                        /{total}
                      </span>
                    </span>
                    <span
                      dir="ltr"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        padding: '3px 9px',
                        borderRadius: 999,
                        border: `1px solid ${tokens.border}`,
                        backgroundColor: tokens.card,
                        fontSize: 13.5,
                        fontWeight: 700,
                        color: pctTone,
                      }}
                    >
                      {pct}%
                    </span>
                  </div>
                  <div
                    style={{
                      fontFamily: MADAR_DISPLAY_FONT,
                      fontWeight: MADAR_DISPLAY_WEIGHT,
                      fontSize: hasShields ? 27 : 30,
                      lineHeight: 1.18,
                      marginTop: hasShields ? 10 : 12,
                      color: tokens.ink,
                    }}
                  >
                    {rankTitle}
                  </div>
                  <p
                    style={{
                      fontSize: 12.5,
                      lineHeight: 1.5,
                      color: tokens.muted,
                      margin: '4px 0 0',
                    }}
                  >
                    <BdiText text={rankSubtitle} />
                  </p>
                </div>
              ) : (
                /* Square compact header: score beside rank so entire card stays true 440×440 */
                <div>
                  <div style={{ fontSize: 11.5, fontWeight: 700, color: tokens.primary }}>
                    {eyebrow}
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      marginTop: 5,
                    }}
                  >
                    <div style={{ minWidth: 0, flex: '1 1 auto' }}>
                      <div
                        style={{
                          fontFamily: MADAR_DISPLAY_FONT,
                          fontWeight: MADAR_DISPLAY_WEIGHT,
                          fontSize: 23,
                          lineHeight: 1.16,
                          color: tokens.ink,
                        }}
                      >
                        {rankTitle}
                      </div>
                      <p
                        style={{
                          fontSize: 11.5,
                          lineHeight: 1.45,
                          color: tokens.muted,
                          margin: '3px 0 0',
                        }}
                      >
                        <BdiText text={rankSubtitle} />
                      </p>
                    </div>

                    <div
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                        backgroundColor: tokens.card,
                        border: `1px solid ${tokens.border}`,
                        borderRadius: 12,
                        padding: '6px 12px',
                      }}
                    >
                      <span
                        dir="ltr"
                        style={{
                          fontFamily: MADAR_DISPLAY_FONT,
                          fontWeight: MADAR_DISPLAY_WEIGHT,
                          fontSize: 34,
                          lineHeight: 1,
                          color: tokens.ink,
                        }}
                      >
                        {score}
                        <span style={{ fontSize: 18, color: tokens.muted }}>/{total}</span>
                      </span>
                      <span
                        dir="ltr"
                        style={{
                          fontSize: 11,
                          fontWeight: 700,
                          color: pctTone,
                          marginTop: 2,
                        }}
                      >
                        {pct}%
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Optional 3-shield meter bar strip (Simulator) */}
              {hasShields && shields && (
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(${shields.length}, minmax(0, 1fr))`,
                    gap: 8,
                  }}
                >
                  {shields.map((shield) => {
                    const barColor =
                      shield.value >= 75
                        ? tokens.success
                        : shield.value >= 45
                          ? tokens.warning
                          : tokens.destructive;
                    return (
                      <div
                        key={shield.label}
                        style={{
                          backgroundColor: tokens.card,
                          border: `1px solid ${tokens.border}`,
                          borderRadius: 10,
                          padding: isStory ? '8px 9px' : '6px 8px',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'baseline',
                            justifyContent: 'space-between',
                            gap: 4,
                            fontSize: isStory ? 11.5 : 10.5,
                            fontWeight: 700,
                          }}
                        >
                          <span style={{ color: tokens.ink }}>{shield.label}</span>
                          <span dir="ltr" style={{ color: barColor }}>
                            {shield.value}%
                          </span>
                        </div>
                        <div
                          style={{
                            marginTop: 5,
                            height: 4,
                            width: '100%',
                            borderRadius: 999,
                            backgroundColor: tokens.mutedSurface,
                            overflow: 'hidden',
                          }}
                        >
                          <div
                            style={{
                              height: '100%',
                              width: `${Math.max(0, Math.min(100, shield.value))}%`,
                              borderRadius: 999,
                              backgroundColor: barColor,
                            }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Full-width Al-Madar node tiles */}
              <div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(${layout.cols}, minmax(0, 1fr))`,
                    gap: layout.gap,
                    direction: 'rtl',
                  }}
                >
                  {tiles.map((item, idx) => {
                    const isPass = item.state === 'pass';
                    const isPending = item.state === 'pending';
                    const glyphColor = isPass
                      ? tokens.ground
                      : isPending
                        ? tokens.muted
                        : tokens.destructive;
                    const stateLabel = isPass
                      ? passLegend
                      : (missLegend ?? (isPending ? 'قيد الانتظار' : 'خطأ'));

                    return (
                      <div
                        key={item.id}
                        role="img"
                        aria-label={`الموقف ${idx + 1}: ${stateLabel}`}
                        style={{
                          height: layout.tileHeight,
                          borderRadius: layout.radius,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          backgroundColor: isPass ? tokens.success : tokens.card,
                          border: isPass
                            ? 'none'
                            : `1.5px solid ${isPending ? tokens.border : tokens.destructive}`,
                          boxSizing: 'border-box',
                        }}
                      >
                        <TileGlyph state={item.state} color={glyphColor} size={layout.iconSize} />
                      </div>
                    );
                  })}
                </div>

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 14,
                    marginTop: isStory ? 9 : 6,
                    fontSize: isStory ? 11.5 : 11,
                    color: tokens.muted,
                  }}
                >
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <TileGlyph state="pass" color={tokens.success} size={12} />
                    <span>{passLegend}</span>
                  </span>
                  {missLegend && (
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <TileGlyph
                        state={missVariant === 'pending' ? 'pending' : 'fail'}
                        color={missVariant === 'pending' ? tokens.muted : tokens.destructive}
                        size={12}
                      />
                      <span>{missLegend}</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Hairline-separated context metrics */}
              <div
                style={{
                  display: 'flex',
                  gap: 14,
                  paddingTop: isStory ? 12 : 9,
                  borderTop: `1px solid ${tokens.border}`,
                }}
              >
                {metrics.map((m, idx) => (
                  <React.Fragment key={`${m.label}-${idx}`}>
                    {idx > 0 && (
                      <span
                        aria-hidden="true"
                        style={{ width: 1, alignSelf: 'stretch', backgroundColor: tokens.border }}
                      />
                    )}
                    <div style={{ flex: '1 1 0', minWidth: 0 }}>
                      <div style={{ fontSize: isStory ? 11.5 : 11, color: tokens.muted }}>
                        {m.label}
                      </div>
                      <div
                        dir="rtl"
                        style={{
                          fontFamily: MADAR_DISPLAY_FONT,
                          fontWeight: MADAR_DISPLAY_WEIGHT,
                          fontSize: isStory ? 20 : 18,
                          lineHeight: 1.2,
                          marginTop: 2,
                          color: tokens.ink,
                        }}
                      >
                        <BdiText text={m.value} />
                      </div>
                      <div
                        dir="rtl"
                        style={{ fontSize: isStory ? 11.5 : 10.5, color: tokens.muted, marginTop: 2 }}
                      >
                        <BdiText text={m.note} />
                      </div>
                    </div>
                  </React.Fragment>
                ))}
              </div>
            </div>
          );
        }}
      </BrandShareFrame>
    );
  },
);

export default AmanScoreShareCard;
