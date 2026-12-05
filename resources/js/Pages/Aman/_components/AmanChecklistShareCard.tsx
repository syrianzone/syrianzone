import { forwardRef, useMemo } from 'react';
import BdiText from '@/Components/BdiText';
import BrandShareFrame, {
  MADAR_DISPLAY_FONT,
  MADAR_DISPLAY_WEIGHT,
  ShareNode,
} from '@/Components/share/BrandShareFrame';
import { ARABIC_COUNTS, formatArabicCount } from '@/Domain/aman/plural';
import { AMAN_SHARE_URLS } from '@/Domain/aman/tracks';
import type { AmanChecklist } from '@/Domain/aman/types';
import { encodeQrMatrix, qrMatrixToSvgPath } from '@/Lib/qr';

export interface AmanChecklistShareCardProps {
  checklist: AmanChecklist;
  checked?: Record<string, boolean>;
  themeKey: string;
  format?: 'story' | 'square';
}

/** Al-Madar Nili ink — ensures crisp scannability on white QR quiet zone. */
const MADAR_QR_INK = '#171A2E';

/**
 * Shareable reference card for one «فحص أمانك في 3 دقائق» checklist tab
 * (9:16 story `360×640` or true 1:1 square `440×440`):
 * - Clean family-ready numbered steps (1..N), never mixed with partial personal checks
 * - Optional completion badge only when the user finished 100% of this list
 * - Scannable Al-Madar QR code with ISO 4-module quiet zone linking to `?list={id}`.
 */
const AmanChecklistShareCard = forwardRef<HTMLDivElement, AmanChecklistShareCardProps>(
  function AmanChecklistShareCard({ checklist, checked, themeKey, format = 'story' }, ref) {
    const isStory = format === 'story';
    const isSixItems = checklist.items.length >= 6;
    const deepUrl = `${AMAN_SHARE_URLS.checklist}?list=${checklist.id}`;

    const doneCount = useMemo(
      () => checklist.items.filter((item) => Boolean(checked?.[item.id])).length,
      [checked, checklist.items],
    );
    const allDone = checklist.items.length > 0 && doneCount === checklist.items.length;

    const qr = useMemo(() => {
      const matrix = encodeQrMatrix(deepUrl);
      // ISO/IEC 18004 standard 4-module quiet zone for fast phone camera scanning
      return qrMatrixToSvgPath(matrix, 4);
    }, [deepUrl]);

    const qrSize = isStory ? 76 : 64;
    const stepsLabel = formatArabicCount(checklist.items.length, ARABIC_COUNTS.step);
    const minutesLabel = formatArabicCount(checklist.estimatedMinutes, ARABIC_COUNTS.minute);

    return (
      <BrandShareFrame
        ref={ref}
        id="aman-checklist-card-canvas"
        themeId={themeKey}
        moduleLabel="فحص الأمان"
        shareUrl="syrian.zone/aman/checklist"
        footerLabel={`${stepsLabel} · ${minutesLabel}`}
        format={format}
      >
        {(tokens) => (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              gap: isStory ? (isSixItems ? 10 : 14) : 10,
              flex: '1 1 auto',
            }}
          >
            {/* Checklist Heading */}
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: isStory ? 11.5 : 11,
                    fontWeight: 700,
                    color: tokens.primary,
                  }}
                >
                  <ShareNode size={6} color={tokens.node} />
                  <span>{checklist.audienceHint}</span>
                </div>

                {allDone && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '2px 7px',
                      borderRadius: 999,
                      backgroundColor: tokens.card,
                      border: `1px solid ${tokens.success}`,
                      fontSize: 10,
                      fontWeight: 700,
                      color: tokens.success,
                      flexShrink: 0,
                    }}
                  >
                    <svg width="10" height="10" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                      <path
                        d="M3.2 8.4L6.4 11.6L12.8 4.6"
                        stroke={tokens.success}
                        strokeWidth="2.4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span>مكتملة</span>
                  </span>
                )}
              </div>

              <div
                style={{
                  fontFamily: MADAR_DISPLAY_FONT,
                  fontWeight: MADAR_DISPLAY_WEIGHT,
                  fontSize: isStory ? (isSixItems ? 22 : 24) : 20,
                  lineHeight: 1.2,
                  marginTop: isStory ? 5 : 4,
                  color: tokens.ink,
                }}
              >
                <BdiText text={checklist.title} />
              </div>

              {isStory && (
                <p
                  style={{
                    fontSize: isSixItems ? 11 : 11.5,
                    lineHeight: 1.44,
                    color: tokens.muted,
                    margin: '4px 0 0',
                  }}
                >
                  <BdiText text={checklist.subtitle} />
                </p>
              )}
            </div>

            {/* Numbered Checklist Steps: vertical list in story, compact 2-col grid in square */}
            {isStory ? (
              <div
                style={{
                  borderTop: `1px solid ${tokens.border}`,
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {checklist.items.map((item, idx) => (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 9,
                      padding: isSixItems ? '5.5px 0' : '7.5px 0',
                      borderBottom:
                        idx < checklist.items.length - 1 ? `1px solid ${tokens.border}` : 'none',
                    }}
                  >
                    <span
                      dir="ltr"
                      style={{
                        width: 19,
                        height: 19,
                        borderRadius: 5.5,
                        flexShrink: 0,
                        marginTop: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 10.5,
                        fontWeight: 700,
                        backgroundColor: tokens.card,
                        border: `1.25px solid ${tokens.primary}`,
                        boxSizing: 'border-box',
                        color: tokens.primary,
                      }}
                    >
                      {idx + 1}
                    </span>

                    <span
                      style={{
                        flex: '1 1 0',
                        minWidth: 0,
                        fontSize: isSixItems ? 11.8 : 12.5,
                        fontWeight: 700,
                        lineHeight: 1.34,
                        color: tokens.ink,
                      }}
                    >
                      <BdiText text={item.title} />
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                  gap: 6,
                }}
              >
                {checklist.items.map((item, idx) => {
                  const isOddTrailing =
                    checklist.items.length % 2 === 1 && idx === checklist.items.length - 1;
                  return (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 6,
                      padding: '6px 7px',
                      borderRadius: 9,
                      backgroundColor: tokens.card,
                      border: `1px solid ${tokens.border}`,
                      ...(isOddTrailing ? { gridColumn: '1 / -1' } : {}),
                    }}
                  >
                    <span
                      dir="ltr"
                      style={{
                        width: 17,
                        height: 17,
                        borderRadius: 5,
                        flexShrink: 0,
                        marginTop: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 10,
                        fontWeight: 700,
                        backgroundColor: tokens.ground,
                        border: `1.2px solid ${tokens.primary}`,
                        boxSizing: 'border-box',
                        color: tokens.primary,
                      }}
                    >
                      {idx + 1}
                    </span>

                    <span
                      style={{
                        flex: '1 1 0',
                        minWidth: 0,
                        fontSize: 10.4,
                        fontWeight: 700,
                        lineHeight: 1.3,
                        color: tokens.ink,
                      }}
                    >
                      <BdiText text={item.title} />
                    </span>
                  </div>
                  );
                })}
              </div>
            )}

            {/* Scannable QR Code Band */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                paddingTop: isStory ? 10 : 8,
                borderTop: `1px solid ${tokens.border}`,
              }}
            >
              <div style={{ flex: '1 1 0', minWidth: 0 }}>
                <div
                  style={{
                    fontFamily: MADAR_DISPLAY_FONT,
                    fontWeight: MADAR_DISPLAY_WEIGHT,
                    fontSize: isStory ? 14.5 : 13.5,
                    lineHeight: 1.24,
                    color: tokens.ink,
                  }}
                >
                  امسح الرمز للخطوات التفصيلية
                </div>
                <p
                  style={{
                    fontSize: isStory ? 11 : 10.5,
                    lineHeight: 1.42,
                    color: tokens.muted,
                    margin: '3px 0 0',
                  }}
                >
                  افتح القائمة التفاعلية مباشرة أو شارك البطاقة مع أهلك لحماية هواتفهم.
                </p>
              </div>

              <div
                style={{
                  backgroundColor: '#FFFFFF',
                  padding: 3,
                  borderRadius: 9,
                  border: `1px solid ${tokens.border}`,
                  flexShrink: 0,
                  lineHeight: 0,
                }}
              >
                <svg
                  width={qrSize}
                  height={qrSize}
                  viewBox={`0 0 ${qr.viewBoxSize} ${qr.viewBoxSize}`}
                  shapeRendering="crispEdges"
                  role="img"
                  aria-label={`رمز QR لفتح قائمة ${checklist.title}`}
                  style={{ display: 'block' }}
                >
                  <rect width={qr.viewBoxSize} height={qr.viewBoxSize} fill="#FFFFFF" />
                  <path d={qr.path} fill={MADAR_QR_INK} />
                </svg>
              </div>
            </div>
          </div>
        )}
      </BrandShareFrame>
    );
  },
);

export default AmanChecklistShareCard;
