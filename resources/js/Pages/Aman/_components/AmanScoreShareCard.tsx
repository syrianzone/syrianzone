import React, { forwardRef } from 'react';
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

export interface AmanScoreShareCardProps {
  /** DOM id for isolated PNG export capture. */
  canvasId?: string;
  themeKey: string;
  format?: 'story' | 'square';
  moduleLabel: string;
  shareUrl: string;
  eyebrow: string;
  score: number;
  total: number;
  rankTitle: string;
  rankSubtitle: string;
  tiles: readonly AmanScoreTile[];
  passLegend: string;
  missLegend?: string;
  missVariant?: 'fail' | 'pending';
  metrics: readonly [AmanScoreMetric, AmanScoreMetric] | readonly [AmanScoreMetric];
}

function computeTileLayout(
  count: number,
  isStory: boolean,
): { cols: number; tile: number; gap: number; fontSize: number } {
  if (count <= 4) {
    return { cols: Math.max(1, count), tile: 44, gap: 10, fontSize: 17 };
  }
  if (count <= 8) {
    return isStory
      ? { cols: 4, tile: 44, gap: 10, fontSize: 17 }
      : { cols: count, tile: 40, gap: 8, fontSize: 15 };
  }
  if (count <= 12) {
    return isStory
      ? { cols: 6, tile: 38, gap: 8, fontSize: 15 }
      : { cols: count, tile: 26, gap: 6, fontSize: 12 };
  }
  if (count <= 20) {
    return isStory
      ? { cols: 10, tile: 26, gap: 5, fontSize: 12 }
      : { cols: 10, tile: 33, gap: 6, fontSize: 14 };
  }
  // 21+ items (e.g. 21-item 3-minute checklist): balanced 7-column grid
  return isStory
    ? { cols: 7, tile: 36, gap: 8, fontSize: 14 }
    : { cols: 7, tile: 34, gap: 7, fontSize: 14 };
}

/**
 * Result share card for Aman scored tests (9:16 story or 1:1 square), built in
 * the exact Al-Madar visual language of FakeNewsShareCard:
 * - big Beiruti score & rank headline
 * - round-by-round answer tiles in the brand node's rounded-square silhouette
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
      eyebrow,
      score,
      total,
      rankTitle,
      rankSubtitle,
      tiles,
      passLegend,
      missLegend,
      missVariant = 'fail',
      metrics,
    },
    ref,
  ) {
    const isStory = format === 'story';
    const pct = total > 0 ? Math.round((score / total) * 100) : 0;
    const layout = computeTileLayout(tiles.length, isStory);

    return (
      <BrandShareFrame
        ref={ref}
        id={canvasId}
        themeId={themeKey}
        moduleLabel={moduleLabel}
        shareUrl={shareUrl}
        format={format}
      >
        {(tokens) => (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: isStory ? 'space-between' : 'flex-start',
              gap: isStory ? 26 : 18,
              flex: isStory ? '1 1 auto' : undefined,
            }}
          >
            {/* Score & Rank */}
            <div style={{ paddingTop: isStory ? 10 : 0 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: tokens.primary }}>{eyebrow}</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginTop: 6 }}>
                <span
                  dir="ltr"
                  style={{
                    fontFamily: MADAR_DISPLAY_FONT,
                    fontWeight: MADAR_DISPLAY_WEIGHT,
                    fontSize: isStory ? 88 : 72,
                    lineHeight: 1,
                    color: tokens.ink,
                  }}
                >
                  {score}
                  <span style={{ fontSize: isStory ? 36 : 30, color: tokens.muted }}>/{total}</span>
                </span>
                <span style={{ fontSize: 15, fontWeight: 700, color: tokens.primary }}>{pct}%</span>
              </div>
              <div
                style={{
                  fontFamily: MADAR_DISPLAY_FONT,
                  fontWeight: MADAR_DISPLAY_WEIGHT,
                  fontSize: isStory ? 32 : 28,
                  lineHeight: 1.2,
                  marginTop: isStory ? 16 : 12,
                  color: tokens.ink,
                }}
              >
                {rankTitle}
              </div>
              <p style={{ fontSize: 13.5, lineHeight: 1.6, color: tokens.muted, margin: '6px 0 0' }}>
                {rankSubtitle}
              </p>
            </div>

            {/* Item-by-item Al-Madar node tiles */}
            <div>
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: `repeat(${layout.cols}, ${layout.tile}px)`,
                  gap: layout.gap,
                  direction: 'rtl',
                }}
              >
                {tiles.map((item) => {
                  const isPass = item.state === 'pass';
                  const isPending = item.state === 'pending';

                  return (
                    <div
                      key={item.id}
                      style={{
                        width: layout.tile,
                        height: layout.tile,
                        borderRadius: Math.round(layout.tile * 0.284),
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: layout.fontSize,
                        fontWeight: 700,
                        backgroundColor: isPass ? tokens.success : 'transparent',
                        border: isPass
                          ? 'none'
                          : `1.5px solid ${isPending ? tokens.border : tokens.destructive}`,
                        boxSizing: 'border-box',
                        color: isPass
                          ? tokens.ground
                          : isPending
                            ? tokens.muted
                            : tokens.destructive,
                      }}
                    >
                      {isPass ? '✓' : isPending ? '·' : '✕'}
                    </div>
                  );
                })}
              </div>

              <div style={{ display: 'flex', gap: 14, marginTop: 10, fontSize: 12, color: tokens.muted }}>
                <span>✓ {passLegend}</span>
                {missLegend && (
                  <span>
                    {missVariant === 'pending' ? '·' : '✕'} {missLegend}
                  </span>
                )}
              </div>
            </div>

            {/* Hairline-separated context metrics */}
            <div style={{ display: 'flex', gap: 18, paddingTop: 14, borderTop: `1px solid ${tokens.border}` }}>
              {metrics.map((m, idx) => (
                <React.Fragment key={`${m.label}-${idx}`}>
                  {idx > 0 && (
                    <span
                      aria-hidden="true"
                      style={{ width: 1, alignSelf: 'stretch', backgroundColor: tokens.border }}
                    />
                  )}
                  <div style={{ flex: '1 1 0', minWidth: 0 }}>
                    <div style={{ fontSize: 12, color: tokens.muted }}>{m.label}</div>
                    <div
                      dir="auto"
                      style={{
                        fontFamily: MADAR_DISPLAY_FONT,
                        fontWeight: MADAR_DISPLAY_WEIGHT,
                        fontSize: 22,
                        lineHeight: 1.25,
                        marginTop: 4,
                        color: tokens.ink,
                      }}
                    >
                      {m.value}
                    </div>
                    <div style={{ fontSize: 12, color: tokens.muted, marginTop: 2 }}>{m.note}</div>
                  </div>
                </React.Fragment>
              ))}
            </div>
          </div>
        )}
      </BrandShareFrame>
    );
  },
);

export default AmanScoreShareCard;
