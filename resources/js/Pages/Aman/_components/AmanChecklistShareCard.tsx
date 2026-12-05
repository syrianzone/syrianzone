import { forwardRef, useMemo } from 'react';
import BrandShareFrame, {
  MADAR_DISPLAY_FONT,
  MADAR_DISPLAY_WEIGHT,
  ShareNode,
} from '@/Components/share/BrandShareFrame';
import { AMAN_SHARE_URLS } from '@/Domain/aman/content';
import type { AmanChecklist } from '@/Domain/aman/types';
import { encodeQrMatrix, qrMatrixToSvgPath } from '@/Lib/qr';

export interface AmanChecklistShareCardProps {
  checklist: AmanChecklist;
  checked?: Record<string, boolean>;
  themeKey: string;
  format?: 'story' | 'square';
}

/**
 * Shareable reference card for one «فحص أمانك بـ 3 دقائق» checklist tab
 * (9:16 story or 1:1 square): lists the checklist's actual steps so family
 * members can read them straight from WhatsApp/social media, paired with a
 * scannable QR code linking straight to the active tab.
 */
const AmanChecklistShareCard = forwardRef<HTMLDivElement, AmanChecklistShareCardProps>(
  function AmanChecklistShareCard({ checklist, checked, themeKey, format = 'story' }, ref) {
    const isStory = format === 'story';
    const isSixItems = checklist.items.length >= 6;
    const deepUrl = `${AMAN_SHARE_URLS.checklist}?list=${checklist.id}`;

    const qr = useMemo(() => {
      const matrix = encodeQrMatrix(deepUrl);
      return qrMatrixToSvgPath(matrix, 2);
    }, [deepUrl]);

    const qrSize = isStory ? 78 : 72;

    return (
      <BrandShareFrame
        ref={ref}
        id="aman-checklist-card-canvas"
        themeId={themeKey}
        moduleLabel="فحص الأمان"
        shareUrl="syrian.zone/aman/checklist"
        footerLabel={`${checklist.items.length} خطوات عملية`}
        format={format}
      >
        {(tokens) => (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: isStory ? 'space-between' : 'flex-start',
              gap: isStory ? (isSixItems ? 14 : 18) : 14,
              flex: isStory ? '1 1 auto' : undefined,
            }}
          >
            {/* Checklist Heading */}
            <div>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 7,
                  fontSize: 12,
                  fontWeight: 700,
                  color: tokens.primary,
                }}
              >
                <ShareNode size={6} color={tokens.node} />
                <span>قائمة أمان للمشاركة مع العائلة</span>
              </div>

              <div
                style={{
                  fontFamily: MADAR_DISPLAY_FONT,
                  fontWeight: MADAR_DISPLAY_WEIGHT,
                  fontSize: isStory ? 25 : 22,
                  lineHeight: 1.22,
                  marginTop: 6,
                  color: tokens.ink,
                }}
              >
                {checklist.title}
              </div>

              <p
                style={{
                  fontSize: isStory ? 12 : 11.5,
                  lineHeight: 1.5,
                  color: tokens.muted,
                  margin: '5px 0 0',
                }}
              >
                {checklist.subtitle}
              </p>
            </div>

            {/* Numbered Checklist Steps */}
            <div
              style={{
                borderTop: `1px solid ${tokens.border}`,
                display: 'flex',
                flexDirection: 'column',
              }}
            >
              {checklist.items.map((item, idx) => {
                const isDone = Boolean(checked?.[item.id]);
                const rowPad = isStory ? (isSixItems ? '7px 0' : '9px 0') : isSixItems ? '6px 0' : '7px 0';

                return (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: 10,
                      padding: rowPad,
                      borderBottom:
                        idx < checklist.items.length - 1 ? `1px solid ${tokens.border}` : 'none',
                    }}
                  >
                    <span
                      dir="ltr"
                      style={{
                        width: 20,
                        height: 20,
                        borderRadius: 6,
                        flexShrink: 0,
                        marginTop: 1,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: 11,
                        fontWeight: 700,
                        backgroundColor: isDone ? tokens.success : 'transparent',
                        border: isDone ? 'none' : `1.5px solid ${tokens.primary}`,
                        boxSizing: 'border-box',
                        color: isDone ? tokens.ground : tokens.primary,
                      }}
                    >
                      {isDone ? '✓' : idx + 1}
                    </span>

                    <span
                      style={{
                        flex: '1 1 0',
                        minWidth: 0,
                        fontSize: isStory ? (isSixItems ? 12.5 : 13) : isSixItems ? 12 : 12.5,
                        fontWeight: 700,
                        lineHeight: 1.38,
                        color: tokens.ink,
                      }}
                    >
                      {item.title}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Scannable QR Code Band */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 14,
                paddingTop: 12,
                borderTop: `1px solid ${tokens.border}`,
              }}
            >
              <div style={{ flex: '1 1 0', minWidth: 0 }}>
                <div
                  style={{
                    fontFamily: MADAR_DISPLAY_FONT,
                    fontWeight: MADAR_DISPLAY_WEIGHT,
                    fontSize: 15,
                    lineHeight: 1.25,
                    color: tokens.ink,
                  }}
                >
                  امسح الرمز للخطوات التفصيلية
                </div>
                <p
                  style={{
                    fontSize: 11.5,
                    lineHeight: 1.45,
                    color: tokens.muted,
                    margin: '4px 0 0',
                  }}
                >
                  افتح القائمة التفاعلية مباشرة أو شارك البطاقة مع أهلك لحماية هواتفهم.
                </p>
              </div>

              <div
                style={{
                  backgroundColor: '#FFFFFF',
                  padding: 5,
                  borderRadius: 10,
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
                  <path d={qr.path} fill="#0F172A" />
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
