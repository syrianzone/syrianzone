import React, { useCallback, useEffect, useMemo, useState } from 'react';
import BrandShareFrame, {
  MADAR_DISPLAY_FONT,
  MADAR_DISPLAY_WEIGHT,
  ShareFacts,
  type ShareFrameFormat,
} from '@/Components/share/BrandShareFrame';
import ShareImageDialog, {
  type ShareCardStatus,
  type ShareThemeChoice,
} from '@/Components/share/ShareImageDialog';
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
  world: WorldBundle | null;
  mapStatus: ShareCardStatus;
  onMapRenderFailedChange?: (failed: boolean) => void;
}

function classificationDotColor(cls: Classification, isDark: boolean): string {
  if (cls === 'optimal') return isDark ? '#4ade80' : '#0f7a4d';
  if (cls === 'alternative') return isDark ? '#fbbf24' : '#b45309';
  return isDark ? '#f87171' : '#b91c1c';
}

const MAX_SQUARE_GUESS_MARKERS = 18;
const MAX_STORY_GUESS_MARKERS = 28;

type RouteToken =
  | { kind: 'country'; code: string; isStart: boolean; isEnd: boolean }
  | { kind: 'collapsed'; count: number };

function buildDisplayRoute(path: readonly string[], isStory: boolean): RouteToken[] {
  const toCountry = (code: string, index: number): RouteToken => ({
    kind: 'country',
    code,
    isStart: index === 0,
    isEnd: index === path.length - 1,
  });

  if (isStory) {
    if (path.length <= 7) {
      return path.map((code, i) => toCountry(code, i));
    }
    return [
      toCountry(path[0], 0),
      toCountry(path[1], 1),
      toCountry(path[2], 2),
      { kind: 'collapsed', count: path.length - 5 },
      toCountry(path[path.length - 2], path.length - 2),
      toCountry(path[path.length - 1], path.length - 1),
    ];
  }

  // Square 1:1 layout keeps the route to a single compact strip without
  // `text-overflow: ellipsis` (which html2canvas mis-measures on RTL Arabic).
  const labelLen = (code: string) => (ENTITY_BY_ID.get(code)?.nameAr ?? code).length;
  if (path.length <= 4) {
    const totalChars = path.reduce((sum, code) => sum + labelLen(code), 0);
    if (totalChars <= 30 || path.length <= 2) {
      return path.map((code, i) => toCountry(code, i));
    }
    return [
      toCountry(path[0], 0),
      { kind: 'collapsed', count: path.length - 2 },
      toCountry(path[path.length - 1], path.length - 1),
    ];
  }
  const withFirstChars = labelLen(path[0]) + labelLen(path[1]) + labelLen(path[path.length - 1]);
  if (withFirstChars <= 26) {
    return [
      toCountry(path[0], 0),
      toCountry(path[1], 1),
      { kind: 'collapsed', count: path.length - 3 },
      toCountry(path[path.length - 1], path.length - 1),
    ];
  }
  return [
    toCountry(path[0], 0),
    { kind: 'collapsed', count: path.length - 2 },
    toCountry(path[path.length - 1], path.length - 1),
  ];
}

function JisrShareCard({
  round,
  themeId,
  format,
  cardRef,
  world,
  mapStatus,
  onMapRenderFailedChange,
}: JisrShareCardProps) {

  const target = ENTITY_BY_ID.get(round.targetId);
  const targetLabel = target?.nameAr ?? round.targetId;
  const targetMeta = TARGETS[round.targetId];
  const diffCfg = DIFFICULTY_CONFIG[round.difficulty];
  const isStory = format === 'story';
  const squareTitleSize = targetLabel.length > 18 ? 16.5 : targetLabel.length > 12 ? 18.5 : 21;
  const path = round.winningPath ?? round.revealedPath ?? [START_ID, round.targetId];
  const playerBridgeSteps = Math.max(1, path.length - 1);
  const optimalSteps = targetMeta ? targetMeta.optimalAll : playerBridgeSteps;
  const optimalGuesses = Math.max(1, optimalSteps - 1);

  const resolvedTokens = resolveShareBrandTokens(themeId);
  const mapW = isStory ? 308 : 394;
  const mapH = isStory ? 196 : 132;
  const routeTokens = useMemo(() => buildDisplayRoute(path, isStory), [path, isStory]);
  const maxMarkers = isStory ? MAX_STORY_GUESS_MARKERS : MAX_SQUARE_GUESS_MARKERS;
  const visibleGuesses = round.guesses.slice(0, maxMarkers);
  const extraGuesses = Math.max(0, round.guesses.length - visibleGuesses.length);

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

  useEffect(() => {
    if (!onMapRenderFailedChange) return;
    if (!world) {
      onMapRenderFailedChange(false);
      return;
    }
    onMapRenderFailedChange(mapDataUrl === null);
  }, [world, mapDataUrl, onMapRenderFailedChange]);

  return (
    <BrandShareFrame
      ref={cardRef}
      themeId={themeId}
      moduleLabel="لعبة جسر · Jisr"
      shareUrl="syrian.zone/games/jisr"
      footerLabel={`المستوى: ${diffCfg.labelAr}`}
      format={format}
      fixedSquare
    >
      {(tokens) => {
        const panelBg = tokens.isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.035)';
        const accentGreen = tokens.isDark ? '#22c55e' : '#13935a';
        const accentTarget = tokens.isDark ? '#38bdf8' : '#2563eb';
        const accentGold = tokens.isDark ? '#efb83b' : '#d89b1c';
        const markerSize = isStory ? 14 : 12;

        return (
          <div style={{ display: 'flex', flexDirection: 'column', gap: isStory ? 14 : 8 }}>
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                textAlign: 'center',
                gap: isStory ? 5 : 4,
              }}
            >
              <span
                style={{
                  fontSize: isStory ? 12 : 11.5,
                  fontWeight: 700,
                  color: round.perfectBridge ? accentGreen : tokens.muted,
                  whiteSpace: 'nowrap',
                }}
              >
                {round.gaveUp ? 'انتهت الجولة بالاستسلام' : (
                  round.perfectBridge ? '★ جسر مثالي بلا أخطاء' : 'اكتمل الجسر بنجاح'
                )}
              </span>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexWrap: isStory ? 'wrap' : 'nowrap',
                  gap: isStory ? 8 : 6,
                  fontFamily: MADAR_DISPLAY_FONT,
                  fontWeight: MADAR_DISPLAY_WEIGHT,
                  fontSize: isStory ? 25 : squareTitleSize,
                  lineHeight: 1.2,
                  color: tokens.ink,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                  <CountryFlag code={START_ID} size={isStory ? 'md' : 'sm'} />
                  <span>سوريا</span>
                </span>
                <svg
                  aria-hidden="true"
                  width={isStory ? 26 : 22}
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
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    whiteSpace: isStory ? undefined : 'nowrap',
                  }}
                >
                  {target && <CountryFlag code={target.id} size={isStory ? 'md' : 'sm'} />}
                  <span>{targetLabel}</span>
                </span>
              </div>
            </div>

            <div
              style={{
                borderRadius: isStory ? 14 : 12,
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
                      padding: '0 12px',
                      textAlign: 'center',
                      fontSize: 12,
                      color: tokens.muted,
                    }}
                  >
                    {mapStatus === 'error' || world !== null
                      ? 'تعذّر تحميل خريطة المسار'
                      : 'جاري تجهيز الخريطة…'}
                  </div>
                )}
              </div>

              <div
                style={{
                  borderTop: `1px solid ${tokens.border}`,
                  padding: isStory ? '8px 10px' : '5px 9px',
                  fontSize: isStory ? 11 : 10.5,
                  lineHeight: isStory ? 1.5 : 1.4,
                  color: tokens.muted,
                  display: 'flex',
                  flexWrap: isStory ? 'wrap' : 'nowrap',
                  alignItems: 'center',
                  gap: 4,
                  overflow: 'hidden',
                }}
              >
                {routeTokens.map((token, i) => {
                  if (token.kind === 'collapsed') {
                    return (
                      <React.Fragment key={`collapsed-${i}`}>
                        {i > 0 && <span style={{ color: tokens.muted, opacity: 0.65, flexShrink: 0 }}>←</span>}
                        <span
                          style={{
                            flexShrink: 0,
                            padding: '0 5px',
                            borderRadius: 999,
                            backgroundColor: tokens.isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.07)',
                            color: tokens.ink,
                            fontWeight: 700,
                            fontSize: 10,
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <span dir="ltr">+{token.count}</span>
                        </span>
                      </React.Fragment>
                    );
                  }
                  const dotColor = token.isStart
                    ? accentGold
                    : token.isEnd
                      ? accentTarget
                      : accentGreen;
                  return (
                    <React.Fragment key={token.code}>
                      {i > 0 && <span style={{ color: tokens.muted, opacity: 0.65, flexShrink: 0 }}>←</span>}
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            color: token.isStart || token.isEnd ? tokens.ink : tokens.muted,
                            fontWeight: token.isStart || token.isEnd ? 700 : 500,
                            whiteSpace: isStory ? undefined : 'nowrap',
                          }}
                        >
                          {(token.isStart || token.isEnd) && (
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
                          <span>{ENTITY_BY_ID.get(token.code)?.nameAr ?? token.code}</span>
                        </span>
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: isStory ? 8 : 6 }}>
              <div
                style={{
                  borderRadius: isStory ? 12 : 10,
                  border: `1px solid ${tokens.border}`,
                  backgroundColor: panelBg,
                  padding: isStory ? '9px 8px' : '5px 6px',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: isStory ? 10.5 : 10, color: tokens.muted, marginBottom: isStory ? 2 : 1 }}>النقاط</div>
                <div
                  dir="ltr"
                  style={{
                    fontFamily: MADAR_DISPLAY_FONT,
                    fontWeight: MADAR_DISPLAY_WEIGHT,
                    fontSize: isStory ? 22 : 18,
                    lineHeight: 1.15,
                    color: round.score > 0 ? accentGreen : tokens.muted,
                  }}
                >
                  {round.score}
                </div>
              </div>

              <div
                style={{
                  borderRadius: isStory ? 12 : 10,
                  border: `1px solid ${tokens.border}`,
                  backgroundColor: panelBg,
                  padding: isStory ? '9px 8px' : '5px 6px',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: isStory ? 10.5 : 10, color: tokens.muted, marginBottom: isStory ? 2 : 1 }}>التخمينات</div>
                <div
                  dir="ltr"
                  style={{
                    fontFamily: MADAR_DISPLAY_FONT,
                    fontWeight: MADAR_DISPLAY_WEIGHT,
                    fontSize: isStory ? 22 : 18,
                    lineHeight: 1.15,
                    color: tokens.ink,
                  }}
                >
                  {round.guesses.length}
                </div>
              </div>

              <div
                style={{
                  borderRadius: isStory ? 12 : 10,
                  border: `1px solid ${tokens.border}`,
                  backgroundColor: panelBg,
                  padding: isStory ? '9px 8px' : '5px 6px',
                  textAlign: 'center',
                }}
              >
                <div style={{ fontSize: isStory ? 10.5 : 10, color: tokens.muted, marginBottom: isStory ? 2 : 1 }}>أقصر جسر</div>
                <div
                  dir="ltr"
                  style={{
                    fontFamily: MADAR_DISPLAY_FONT,
                    fontWeight: MADAR_DISPLAY_WEIGHT,
                    fontSize: isStory ? 22 : 18,
                    lineHeight: 1.15,
                    color: tokens.ink,
                  }}
                >
                  {optimalGuesses}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: isStory ? 6 : 5 }}>
              {visibleGuesses.length > 0 && (
                <div
                  style={{
                    display: 'flex',
                    flexWrap: isStory ? 'wrap' : 'nowrap',
                    alignItems: 'center',
                    gap: isStory ? 5 : 4,
                    overflow: 'hidden',
                  }}
                >
                  {visibleGuesses.map((g) => (
                    <span
                      key={g.id}
                      style={{
                        display: 'inline-block',
                        flexShrink: 0,
                        width: markerSize,
                        height: markerSize,
                        borderRadius: isStory ? 4 : 3,
                        backgroundColor: classificationDotColor(g.classification, tokens.isDark),
                        opacity: g.viaHint ? 0.55 : 0.95,
                        border: g.viaHint ? `1.5px dashed ${tokens.ink}` : 'none',
                      }}
                    />
                  ))}
                  {extraGuesses > 0 && (
                    <span
                      dir="ltr"
                      style={{
                        flexShrink: 0,
                        fontSize: 10.5,
                        fontWeight: 700,
                        padding: '0 5px',
                        lineHeight: `${markerSize + 2}px`,
                        borderRadius: 999,
                        backgroundColor: panelBg,
                        border: `1px solid ${tokens.border}`,
                        color: tokens.muted,
                      }}
                    >
                      +{extraGuesses}
                    </span>
                  )}
                </div>
              )}
              <ShareFacts
                tokens={tokens}
                fontSize={isStory ? 11.5 : 11}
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
  const [world, setWorld] = useState<WorldBundle | null>(() => getCachedWorldGeoJson());
  const [mapStatus, setMapStatus] = useState<ShareCardStatus>(() =>
    getCachedWorldGeoJson() ? 'ready' : 'loading',
  );
  const [mapRenderFailed, setMapRenderFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (world) {
      setMapStatus('ready');
      return;
    }
    let cancelled = false;
    setMapStatus('loading');
    loadWorldGeoJson()
      .then((bundle) => {
        if (!cancelled) {
          setWorld(bundle);
          setMapStatus('ready');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMapStatus('error');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [world, attempt]);

  const handleRetryMap = useCallback(() => {
    setWorld(null);
    setMapRenderFailed(false);
    setMapStatus('loading');
    setAttempt((n) => n + 1);
  }, []);

  const effectiveCardStatus: ShareCardStatus =
    mapStatus === 'ready' && mapRenderFailed ? 'error' : mapStatus;

  const targetName = ENTITY_BY_ID.get(round.targetId)?.nameAr ?? round.targetId;
  const cardStatusMessage =
    effectiveCardStatus === 'loading'
      ? 'جارٍ تجهيز خريطة المسار قبل التصدير…'
      : effectiveCardStatus === 'error'
        ? 'تعذّر تحميل خريطة المسار. أعد المحاولة لتفعيل التصدير.'
        : 'خريطة المسار جاهزة للتصدير.';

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
      cardStatus={effectiveCardStatus}
      cardStatusMessage={cardStatusMessage}
      onRetryCard={handleRetryMap}
      cardRevision={`${round.id}-${effectiveCardStatus}-${attempt}`}
      renderCard={({ themeId, format, cardRef }) => (
        <JisrShareCard
          round={round}
          themeId={themeId}
          format={format}
          cardRef={cardRef}
          world={world}
          mapStatus={effectiveCardStatus}
          onMapRenderFailedChange={setMapRenderFailed}
        />
      )}
    />
  );
}
