import React, { useEffect, useMemo, useState } from 'react';
import BrandShareFrame, {
  MADAR_DISPLAY_FONT,
  MADAR_DISPLAY_WEIGHT,
  ShareFacts,
  type ShareFrameFormat,
} from '@/Components/share/BrandShareFrame';
import ShareImageDialog, { type ShareThemeChoice } from '@/Components/share/ShareImageDialog';
import { resolveShareBrandTokens } from '@/Lib/theme';
import { DIFFICULTY_CONFIG } from '../../_lib/jisr/engine';
import { ENTITY_BY_ID, START_ID, TARGETS } from '../../_lib/jisr/graph';
import { renderShareMapDataUrl } from '../../_lib/jisr/renderShareMap';
import type { Classification, RoundState } from '../../_lib/jisr/types';
import {
  getCachedWorldGeoJson,
  loadWorldGeoJson,
  type WorldBundle,
} from '../../_lib/jisr/worldData';
import CountryFlag from './CountryFlag';

interface JisrShareCardProps {
  round: RoundState;
  themeId: ShareThemeChoice;
  format: ShareFrameFormat;
  cardRef: React.Ref<HTMLDivElement>;
}

function classificationDotColor(cls: Classification, isDark: boolean): string {
  if (cls === 'optimal') return isDark ? '#4ade80' : '#0f7a4d';
  if (cls === 'alternative') return isDark ? '#fbbf24' : '#b45309';
  return isDark ? '#f87171' : '#b91c1c';
}

function JisrShareCard({
  round,
  themeId,
  format,
  cardRef,
}: JisrShareCardProps) {
  const [world, setWorld] = useState<WorldBundle | null>(() => getCachedWorldGeoJson());

  useEffect(() => {
    if (world) return;
    let cancelled = false;
    loadWorldGeoJson()
      .then((bundle) => {
        if (!cancelled) setWorld(bundle);
      })
      .catch(() => {
        // Leave fallback ocean frame if GeoJSON cannot be fetched
      });
    return () => {
      cancelled = true;
    };
  }, [world]);

  const target = ENTITY_BY_ID.get(round.targetId);
  const targetMeta = TARGETS[round.targetId];
  const diffCfg = DIFFICULTY_CONFIG[round.difficulty];
  const isStory = format === 'story';
  const path = round.winningPath ?? round.revealedPath ?? [START_ID, round.targetId];
  const playerBridgeSteps = Math.max(1, path.length - 1);
  const optimalSteps = targetMeta ? targetMeta.optimalSov : playerBridgeSteps;
  const optimalGuesses = Math.max(1, optimalSteps - 1);

  const resolvedTokens = resolveShareBrandTokens(themeId);
  const mapW = isStory ? 308 : 388;
  const mapH = isStory ? 196 : 174;

  const mapDataUrl = useMemo(() => {
    if (!world) return null;
    return renderShareMapDataUrl({
      world,
      round,
      width: mapW,
      height: mapH,
      isDark: resolvedTokens.isDark,
      dpr: 3,
    });
  }, [world, round, mapW, mapH, resolvedTokens.isDark]);

  return (
    <BrandShareFrame
      ref={cardRef}
      themeId={themeId}
      moduleLabel="لعبة جسر · Jisr"
      shareUrl="syrian.zone/games/jisr"
      footerLabel={`المستوى: ${diffCfg.labelAr}`}
      format={format}
    >
      {(tokens) => {
        const panelBg = tokens.isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.035)';
        const accentGreen = tokens.isDark ? '#22c55e' : '#13935a';
        const accentTarget = tokens.isDark ? '#38bdf8' : '#2563eb';
        const accentGold = tokens.isDark ? '#efb83b' : '#d89b1c';

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: isStory ? 14 : 13 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: round.perfectBridge ? accentGreen : tokens.muted,
                  }}
                >
                  {round.gaveUp ? 'انتهت الجولة بالاستسلام' : (
                    round.perfectBridge ? '★ جسر مثالي بلا أخطاء' : 'اكتمل الجسر بنجاح'
                  )}
                </span>
                <span
                  style={{
                    fontSize: 11.5,
                    fontWeight: 700,
                    padding: '3px 9px',
                    borderRadius: 999,
                    backgroundColor: panelBg,
                    border: `1px solid ${tokens.border}`,
                    color: tokens.ink,
                  }}
                >
                  {diffCfg.labelAr} · <span dir="ltr">×{diffCfg.multiplier}</span>
                </span>
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  fontFamily: MADAR_DISPLAY_FONT,
                  fontWeight: MADAR_DISPLAY_WEIGHT,
                  fontSize: isStory ? 25 : 24,
                  lineHeight: 1.2,
                  color: tokens.ink,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <CountryFlag code={START_ID} size="md" />
                  <span>سوريا</span>
                </span>
                <svg
                  aria-hidden="true"
                  width="26"
                  height="12"
                  viewBox="0 0 26 12"
                  fill="none"
                  style={{ flexShrink: 0, color: accentGold }}
                >
                  <path
                    d="M24 6H2M7 2L2 6L7 10"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {target && <CountryFlag code={target.id} size="md" />}
                  <span>{target?.nameAr ?? round.targetId}</span>
                </span>
              </div>
            </div>

            <div
              style={{
                borderRadius: 14,
                border: `1px solid ${tokens.border}`,
                backgroundColor: panelBg,
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  height: mapH,
                  backgroundColor: tokens.isDark ? '#0c1a30' : '#d4e5f3',
                }}
              >
                {mapDataUrl ? (
                  <img
                    src={mapDataUrl}
                    alt={`خريطة مسار الجسر من سوريا إلى ${target?.nameAr ?? round.targetId}`}
                    width={mapW}
                    height={mapH}
                    style={{
                      width: '100%',
                      height: '100%',
                      display: 'block',
                      objectFit: 'cover',
                    }}
                  />
                ) : (
                  <div
                    style={{
                      width: '100%',
                      height: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 12,
                      color: tokens.muted,
                    }}
                  >
                    جاري تجهيز الخريطة…
                  </div>
                )}
              </div>

              <div
                style={{
                  borderTop: `1px solid ${tokens.border}`,
                  padding: '8px 10px',
                  fontSize: 11,
                  lineHeight: 1.55,
                  color: tokens.muted,
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                {path.map((code, i) => {
                  const isStart = i === 0;
                  const isEnd = i === path.length - 1;
                  const dotColor = isStart
                    ? accentGold
                    : isEnd
                      ? accentTarget
                      : accentGreen;
                  return (
                    <React.Fragment key={code}>
                      {i > 0 && <span style={{ color: tokens.muted, opacity: 0.65 }}>←</span>}
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 4,
                          color: isStart || isEnd ? tokens.ink : tokens.muted,
                          fontWeight: isStart || isEnd ? 700 : 500,
                        }}
                      >
                        {(isStart || isEnd) && (
                          <span
                            aria-hidden="true"
                            style={{
                              display: 'inline-block',
                              width: 6,
                              height: 6,
                              borderRadius: 999,
                              backgroundColor: dotColor,
                              flexShrink: 0,
                            }}
                          />
                        )}
                        <span>{ENTITY_BY_ID.get(code)?.nameAr ?? code}</span>
                      </span>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 }}>
              <div
                style={{
                  borderRadius: 12,
                  border: `1px solid ${tokens.border}`,
                  backgroundColor: panelBg,
                  padding: '9px 8px',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: 10.5, color: tokens.muted, marginBottom: 2 }}>النقاط</div>
                <div
                  dir="ltr"
                  style={{
                    fontFamily: MADAR_DISPLAY_FONT,
                    fontWeight: MADAR_DISPLAY_WEIGHT,
                    fontSize: 22,
                    color: round.score > 0 ? accentGreen : tokens.muted,
                  }}
                >
                  {round.score}
                </div>
              </div>

              <div
                style={{
                  borderRadius: 12,
                  border: `1px solid ${tokens.border}`,
                  backgroundColor: panelBg,
                  padding: '9px 8px',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: 10.5, color: tokens.muted, marginBottom: 2 }}>التخمينات</div>
                <div
                  dir="ltr"
                  style={{
                    fontFamily: MADAR_DISPLAY_FONT,
                    fontWeight: MADAR_DISPLAY_WEIGHT,
                    fontSize: 22,
                    color: tokens.ink,
                  }}
                >
                  {round.guesses.length}
                </div>
              </div>

              <div
                style={{
                  borderRadius: 12,
                  border: `1px solid ${tokens.border}`,
                  backgroundColor: panelBg,
                  padding: '9px 8px',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: 10.5, color: tokens.muted, marginBottom: 2 }}>أقصر جسر</div>
                <div
                  dir="ltr"
                  style={{
                    fontFamily: MADAR_DISPLAY_FONT,
                    fontWeight: MADAR_DISPLAY_WEIGHT,
                    fontSize: 22,
                    color: tokens.ink,
                  }}
                >
                  {optimalGuesses}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                {round.guesses.map((g) => (
                  <span
                    key={g.id}
                    style={{
                      display: 'inline-block',
                      width: 14,
                      height: 14,
                      borderRadius: 4,
                      backgroundColor: classificationDotColor(g.classification, tokens.isDark),
                      opacity: g.viaHint ? 0.55 : 0.95,
                      border: g.viaHint ? `1.5px dashed ${tokens.ink}` : 'none',
                    }}
                  />
                ))}
              </div>
              <ShareFacts
                tokens={tokens}
                fontSize={11.5}
                items={[
                  `الجسر: ${playerBridgeSteps - 1} دول وسطية`,
                  round.hintsUsed > 0 ? `مساعدات: ${round.hintsUsed}` : 'دون مساعدات',
                ]}
              />
            </div>
          </div>
        );
      }}
    </BrandShareFrame>
  );
}

export default function JisrShareDialog({ round, onClose }: {
  round: RoundState;
  onClose: () => void;
}) {
  const targetName = ENTITY_BY_ID.get(round.targetId)?.nameAr ?? round.targetId;
  return (
    <ShareImageDialog
      open
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="مشاركة نتيجة جسر"
      description="احفظ بطاقة النتيجة أو شاركها مباشرة على وسائل التواصل."
      filename={`jisr-${round.targetId.toLowerCase()}.png`}
      shareTitle={`لعبة جسر — سوريا ← ${targetName}`}
      shareText={round.gaveUp
        ? `حاولت الوصول من سوريا إلى ${targetName} في لعبة جسر. جرّب المسار بنفسك!`
        : `مددت جسراً من سوريا إلى ${targetName} في لعبة جسر بـ ${round.guesses.length} تخمينات (${round.score} نقطة)!`}
      allowFormatToggle
      defaultFormat="square"
      analyticsModule="games-jisr"
      renderCard={({ themeId, format, cardRef }) => (
        <JisrShareCard round={round} themeId={themeId} format={format} cardRef={cardRef} />
      )}
    />
  );
}
