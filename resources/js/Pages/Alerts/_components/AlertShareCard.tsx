import React, { useMemo } from 'react';
import BrandShareFrame, {
  MADAR_BODY_FONT,
  MADAR_DISPLAY_FONT,
  MADAR_DISPLAY_WEIGHT,
  ShareFacts,
  ShareNode,
} from '@/Components/share/BrandShareFrame';
import type { ShareFormatChoice, ShareThemeChoice } from '@/Components/share/ShareImageDialog';
import type { AlertGovernorateOption, AlertSeverity, EmergencyAlertDetail } from '@/Domain/alerts/types';
import { isCurrentLifecycle, lifecycleMeta, severityColor, severityMeta } from '@/Domain/alerts/vocabulary';
import type { ShareBrandTokens } from '@/Lib/theme';
import syriaMap from '../../../../og/syria.json';

interface AlertShareCardProps {
  alert: EmergencyAlertDetail;
  governorates?: AlertGovernorateOption[];
  shareUrl: string;
  themeId: ShareThemeChoice;
  format: ShareFormatChoice;
  cardRef: React.Ref<HTMLDivElement>;
}

const SYRIA_WIDTH = syriaMap.width;
const SYRIA_HEIGHT = syriaMap.height;
const SYRIA_PROJECTION = syriaMap.projection;
const SYRIA_GOVERNORATES = Object.entries(syriaMap.governorates) as Array<[string, string]>;

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat('ar-SY-u-nu-latn', {
  day: 'numeric',
  month: 'long',
  timeZone: 'Asia/Damascus',
});

function formatShortSyrianDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return SHORT_DATE_FORMATTER.format(parsed);
}

/**
 * Cleanly trims long official headlines at natural Arabic boundaries without
 * CSS `truncate` (which `html2canvas-pro` clips wrongly in RTL).
 */
function conciseText(raw: string, maxChars: number): string {
  const cleaned = raw.replace(/\s+/g, ' ').trim().replace(/[.。]+$/, '');
  if (cleaned.length <= maxChars) return cleaned;

  const slice = cleaned.slice(0, maxChars);
  const sentenceBreak = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('؛ '));
  if (sentenceBreak >= Math.floor(maxChars * 0.45)) {
    return slice.slice(0, sentenceBreak).trim();
  }

  const wordBreak = slice.lastIndexOf(' ');
  const cut = wordBreak >= Math.floor(maxChars * 0.6) ? slice.slice(0, wordBreak) : slice;
  return `${cut.replace(/[،,:;\-–—]+$/, '').trim()}…`;
}

function summarizeGovernorates(
  govIds: string[],
  nameMap: Map<string, string>,
  isNationwide: boolean,
  areaSummary: string | null,
): string | null {
  if (govIds.length === 0) return null;
  if (isNationwide && govIds.length >= 12 && areaSummary) return null;

  const names = govIds.map((id) => nameMap.get(id) ?? id);
  if (names.length <= 4) {
    return names.join(' · ');
  }
  return `${names.slice(0, 3).join(' · ')} و${names.length - 3} محافظات أخرى`;
}

function projectLonLat(lon: number, lat: number): [number, number] {
  const { minLon, maxLat, kx, scale } = SYRIA_PROJECTION;
  return [(lon - minLon) * kx * scale, (maxLat - lat) * scale];
}

interface ProjectedAlertMapData {
  polygonPaths: Array<{ path: string; severity: AlertSeverity }>;
  viewBox: [number, number, number, number];
  centroid: [number, number] | null;
  showCentroidBeacon: boolean;
}

function buildRingPath(
  ring: number[][],
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
): string | null {
  if (ring.length < 3) return null;
  const segments: string[] = [];
  for (let i = 0; i < ring.length; i += 1) {
    const coord = ring[i];
    if (!Array.isArray(coord) || coord.length < 2) continue;
    const [x, y] = projectLonLat(Number(coord[0]), Number(coord[1]));
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    if (x < bounds.minX) bounds.minX = x;
    if (x > bounds.maxX) bounds.maxX = x;
    if (y < bounds.minY) bounds.minY = y;
    if (y > bounds.maxY) bounds.maxY = y;
    segments.push(`${segments.length === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  return segments.length >= 3 ? `${segments.join('')}Z` : null;
}

function projectAlertGeometry(alert: EmergencyAlertDetail): ProjectedAlertMapData {
  const polygonPaths: ProjectedAlertMapData['polygonPaths'] = [];
  const bounds = {
    minX: Number.POSITIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
  };

  const features = alert.geojson?.features ?? [];
  for (const feature of features) {
    const geom = feature.geometry;
    if (!geom) continue;
    const polygons = geom.type === 'Polygon' ? [geom.coordinates]
      : geom.type === 'MultiPolygon' ? geom.coordinates
      : [];
    const severity = severityMeta(feature.properties?.severity ?? alert.severity).key;
    for (const polygon of polygons) {
      const rings = polygon
        .map((ring) => buildRingPath(ring, bounds))
        .filter((part): part is string => part !== null);
      if (rings.length > 0) polygonPaths.push({ path: rings.join(' '), severity });
    }
  }

  let centroid: [number, number] | null = null;
  if (alert.centroid_lat !== null && alert.centroid_lng !== null) {
    const [cx, cy] = projectLonLat(alert.centroid_lng, alert.centroid_lat);
    if (Number.isFinite(cx) && Number.isFinite(cy)) {
      centroid = [cx, cy];
    }
  }

  const hasPolyBounds =
    Number.isFinite(bounds.minX) &&
    Number.isFinite(bounds.maxX) &&
    Number.isFinite(bounds.minY) &&
    Number.isFinite(bounds.maxY);

  // Keep Syria whole while giving coastal / offshore marine polygons room on the west.
  const pad = 28;
  const vbMinX = Math.max(-220, Math.min(-pad, hasPolyBounds ? bounds.minX - pad : -pad));
  const vbMinY = Math.max(-140, Math.min(-pad, hasPolyBounds ? bounds.minY - pad : -pad));
  const vbMaxX = Math.min(
    SYRIA_WIDTH + 220,
    Math.max(SYRIA_WIDTH + pad, hasPolyBounds ? bounds.maxX + pad : SYRIA_WIDTH + pad),
  );
  const vbMaxY = Math.min(
    SYRIA_HEIGHT + 140,
    Math.max(SYRIA_HEIGHT + pad, hasPolyBounds ? bounds.maxY + pad : SYRIA_HEIGHT + pad),
  );

  const showCentroidBeacon =
    !alert.is_nationwide && centroid !== null && polygonPaths.length === 0;

  return {
    polygonPaths,
    viewBox: [vbMinX, vbMinY, vbMaxX - vbMinX, vbMaxY - vbMinY],
    centroid,
    showCentroidBeacon,
  };
}

interface SyriaHazardMapProps {
  alert: EmergencyAlertDetail;
  severityFill: string;
  severityStroke: string;
  tokens: ShareBrandTokens;
  maxWidth: number;
  maxHeight: number;
}

function SyriaHazardMap({
  alert,
  severityFill,
  severityStroke,
  tokens,
  maxWidth,
  maxHeight,
}: SyriaHazardMapProps) {
  const projected = useMemo(() => projectAlertGeometry(alert), [alert]);
  const affectedGovs = useMemo(() => new Set(alert.governorates), [alert.governorates]);
  const [vx, vy, vw, vh] = projected.viewBox;

  const fitScale = Math.min(maxWidth / vw, maxHeight / vh);
  const svgWidth = Math.max(1, Math.round(vw * fitScale));
  const svgHeight = Math.max(1, Math.round(vh * fitScale));

  const baseLand = tokens.isDark ? 'rgba(226, 232, 240, 0.18)' : 'rgba(23, 26, 46, 0.20)';
  const govBorder = tokens.isDark ? tokens.ground : tokens.card;
  const polyStroke = tokens.isDark ? severityFill : severityStroke;
  const hasPolygons = projected.polygonPaths.length > 0;
  const affectedGovOpacity = hasPolygons
    ? tokens.isDark
      ? 0.24
      : 0.22
    : tokens.isDark
      ? 0.48
      : 0.46;

  return (
    <svg
      width={svgWidth}
      height={svgHeight}
      viewBox={`${vx.toFixed(1)} ${vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}`}
      role="img"
      aria-label={`خريطة النطاق الجغرافي المتأثر: ${alert.area_summary || 'سوريا'}`}
      style={{ display: 'block', flexShrink: 0 }}
    >
      {/* Base Syria silhouette with governorate boundaries */}
      <g strokeLinejoin="round">
        {SYRIA_GOVERNORATES.map(([govId, pathData]) => {
          const isAffected =
            affectedGovs.has(govId) || (alert.is_nationwide && !hasPolygons && affectedGovs.size === 0);
          return (
            <path
              key={govId}
              d={pathData}
              fill={isAffected ? severityFill : baseLand}
              fillOpacity={isAffected ? affectedGovOpacity : 1}
              stroke={govBorder}
              strokeWidth={5}
            />
          );
        })}
      </g>

      {/* Exact official hazard polygons projected on Syria */}
      {hasPolygons && (
        <g strokeLinejoin="round" strokeLinecap="round">
          {projected.polygonPaths.map(({ path, severity }, idx) => (
            <path
              key={idx}
              d={path}
              fill={`var(${severityColor(severity, 'fill')})`}
              fillOpacity={tokens.isDark ? 0.42 : 0.36}
              fillRule="evenodd"
              stroke={`var(${severityColor(severity, tokens.isDark ? 'fill' : 'stroke')})`}
              strokeWidth={13}
            />
          ))}
        </g>
      )}

      {/* Subtle focal marker for localized / coastal / point alerts */}
      {projected.showCentroidBeacon && projected.centroid && (
        <g>
          <circle
            cx={projected.centroid[0]}
            cy={projected.centroid[1]}
            r={50}
            fill={severityFill}
            fillOpacity={tokens.isDark ? 0.26 : 0.24}
          />
          <circle
            cx={projected.centroid[0]}
            cy={projected.centroid[1]}
            r={20}
            fill={polyStroke}
            stroke={govBorder}
            strokeWidth={7}
          />
        </g>
      )}
    </svg>
  );
}

/**
 * Glanceable «المدار» PNG share card for social platforms (1:1 post & 9:16 story):
 * leads with Syria's highlighted hazard map so viewers immediately see if their
 * area is affected, then directs them to syrian.zone/alerts for official safety steps.
 */
export function AlertShareCard({
  alert,
  governorates = [],
  shareUrl,
  themeId,
  format,
  cardRef,
}: AlertShareCardProps) {
  const sev = severityMeta(alert.severity);
  const life = lifecycleMeta(alert.lifecycle_status);
  const isStory = format === 'story';
  const isCurrent = isCurrentLifecycle(alert.lifecycle_status);

  const govNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const gov of governorates) map.set(gov.id, gov.name_ar);
    return map;
  }, [governorates]);

  const areaHeadline = conciseText(
    alert.area_summary || (alert.is_nationwide ? 'عموم المناطق السورية' : 'مناطق محددة على الخريطة'),
    isStory ? 48 : 52,
  );

  const govSummary = useMemo(
    () => summarizeGovernorates(alert.governorates, govNameMap, alert.is_nationwide, alert.area_summary),
    [alert.governorates, govNameMap, alert.is_nationwide, alert.area_summary],
  );

  const headline = conciseText(alert.headline, isStory ? 128 : 112);

  const dateFact = useMemo(() => {
    if (isCurrent && alert.expires_at) {
      const end = formatShortSyrianDate(alert.expires_at);
      return end ? `حتى ${end}` : null;
    }
    return formatShortSyrianDate(alert.sent_at);
  }, [isCurrent, alert.expires_at, alert.sent_at]);

  const ctaHeading = isCurrent
    ? 'اطّلع على تعليمات السلامة والتحديثات المباشرة'
    : 'اطّلع على تفاصيل التحذير وسجل التحديثات';

  const ctaSubline = 'عبر مركز الإنذار المبكر على المساحة السورية';

  const footerSender = conciseText(alert.sender_name, isStory ? 26 : 34);

  return (
    <BrandShareFrame
      ref={cardRef}
      themeId={themeId}
      moduleLabel="الإنذار المبكر"
      shareUrl={shareUrl}
      footerLabel={footerSender}
      format={format}
    >
      {(tokens) => (
        <div
          dir="rtl"
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: isStory ? 'space-between' : 'flex-start',
            gap: isStory ? 24 : 14,
            flex: isStory ? '1 1 auto' : undefined,
            paddingTop: isStory ? 10 : 0,
            paddingBottom: isStory ? 4 : 0,
            fontFamily: MADAR_BODY_FONT,
          }}
        >
          {/* Main editorial stack: severity, horizontal map+area card, and display headline */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: isStory ? 20 : 14,
            }}
          >
            {/* Single severity signal + concise lifecycle & date */}
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  borderRadius: 999,
                  padding: isStory ? '5px 12px' : '4px 12px',
                  fontSize: 12,
                  fontWeight: 700,
                  backgroundColor: `var(${severityColor(sev.key, 'badge')})`,
                  color: 'var(--alert-badge-foreground)',
                  flexShrink: 0,
                }}
              >
                <ShareNode size={6} color="var(--alert-badge-foreground)" />
                <span>{sev.label}</span>
              </span>

              <ShareFacts tokens={tokens} fontSize={12} items={[life.label, dateFact]} />
            </div>

            {/* Unified horizontal cartographic stage — space-efficient in both 1:1 and 9:16 */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: isStory ? 12 : 14,
                borderRadius: 14,
                padding: isStory ? '12px 13px' : '12px 14px',
                backgroundColor: tokens.mutedSurface,
                border: `1px solid ${tokens.border}`,
              }}
            >
              <div
                style={{
                  flex: '1 1 0%',
                  minWidth: 0,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                }}
              >
                <span style={{ fontSize: 11, fontWeight: 600, color: tokens.muted }}>
                  النطاق المتأثر
                </span>
                <span
                  style={{
                    fontFamily: MADAR_DISPLAY_FONT,
                    fontWeight: MADAR_DISPLAY_WEIGHT,
                    fontSize: isStory ? 17 : 18,
                    lineHeight: 1.28,
                    color: tokens.ink,
                  }}
                >
                  {areaHeadline}
                </span>
                {govSummary && govSummary !== areaHeadline && (
                  <span style={{ fontSize: 11.5, lineHeight: 1.45, color: tokens.muted }}>
                    {govSummary}
                  </span>
                )}
              </div>

              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                <SyriaHazardMap
                  alert={alert}
                  severityFill={`var(${severityColor(sev.key, 'fill')})`}
                  severityStroke={`var(${severityColor(sev.key, 'stroke')})`}
                  tokens={tokens}
                  maxWidth={isStory ? 132 : 168}
                  maxHeight={isStory ? 116 : 142}
                />
              </div>
            </div>

            {/* Concise Display Headline */}
            <h2
              style={{
                margin: 0,
                fontFamily: MADAR_DISPLAY_FONT,
                fontWeight: MADAR_DISPLAY_WEIGHT,
                fontSize: isStory ? 24 : 21,
                lineHeight: 1.34,
                color: tokens.ink,
              }}
            >
              {headline}
            </h2>
          </div>

          {/* Complete CTA card anchored cleanly above the footer */}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: 10,
              borderRadius: 12,
              padding: isStory ? '12px 14px' : '10px 12px',
              backgroundColor: tokens.card,
              border: `1px solid ${tokens.border}`,
            }}
          >
            <ShareNode size={8} color={`var(${severityColor(sev.key, 'fill')})`} style={{ marginTop: 5 }} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
              <span style={{ fontSize: isStory ? 13 : 12.5, fontWeight: 700, lineHeight: 1.4, color: tokens.ink }}>
                {ctaHeading}
              </span>
              <span style={{ fontSize: 11.5, lineHeight: 1.4, color: tokens.muted }}>
                {ctaSubline}
              </span>
            </div>
          </div>
        </div>
      )}
    </BrandShareFrame>
  );
}
export default AlertShareCard;
