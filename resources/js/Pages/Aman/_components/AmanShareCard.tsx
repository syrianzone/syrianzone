import { forwardRef } from 'react';
import BdiText from '@/Components/BdiText';
import BrandShareFrame, {
  MADAR_DISPLAY_FONT,
  MADAR_DISPLAY_WEIGHT,
  ShareFacts,
  ShareNode,
} from '@/Components/share/BrandShareFrame';

export interface AmanShareCardProps {
  themeKey: string;
  format?: 'story' | 'square';
  moduleLabel?: string;
  shareUrl: string;
  eyebrow: string;
  headline: string;
  body: string;
  highlightLabel?: string;
  highlightValue?: string;
  contextTag?: string;
  facts?: string[];
  footerLabel?: string;
  badgeTone?: 'primary' | 'success' | 'destructive' | 'warning';
}

function ShieldEmblem({ color, size = 18 }: { color: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0, display: 'block' }}
    >
      <path
        d="M12 2.5L4.5 5.6v5.9c0 4.9 3.2 9.4 7.5 10.7 4.3-1.3 7.5-5.8 7.5-10.7V5.6L12 2.5Z"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M9 12.2l2.1 2.1 4.1-4.3"
        stroke={color}
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Reusable Al-Madar share card for Aman awareness lessons, hub reminders, and
 * emergency guides (9:16 story `360×640` or true 1:1 square `440×440`).
 */
const AmanShareCard = forwardRef<HTMLDivElement, AmanShareCardProps>(function AmanShareCard(
  {
    themeKey,
    format = 'square',
    moduleLabel = 'مركز أمان',
    shareUrl,
    eyebrow,
    headline,
    body,
    highlightLabel,
    highlightValue,
    contextTag,
    facts,
    footerLabel = 'شاركها مع العائلة',
    badgeTone = 'primary',
  },
  ref,
) {
  const isStory = format === 'story';

  return (
    <BrandShareFrame
      ref={ref}
      id="aman-share-card-canvas"
      themeId={themeKey}
      moduleLabel={moduleLabel}
      shareUrl={shareUrl}
      footerLabel={footerLabel}
      format={format}
    >
      {(tokens) => {
        const toneColor =
          badgeTone === 'success'
            ? tokens.success
            : badgeTone === 'destructive'
              ? tokens.destructive
              : badgeTone === 'warning'
                ? tokens.warning
                : tokens.primary;

        const hasHighlight = Boolean(highlightLabel || highlightValue);
        const hasFacts = Boolean(facts && facts.length > 0);
        const ruleBg = tokens.card;

        return (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              gap: isStory ? 22 : 14,
              flex: isStory ? '1 1 auto' : undefined,
            }}
          >
            {/* Eyebrow row + optional context tag */}
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  flexWrap: 'wrap',
                }}
              >
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 7,
                    fontSize: isStory ? 13 : 12,
                    fontWeight: 700,
                    color: toneColor,
                  }}
                >
                  <ShareNode size={7} color={toneColor} />
                  <span>{eyebrow}</span>
                </div>

                {contextTag && (
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      padding: '3px 9px',
                      borderRadius: 999,
                      border: `1px solid ${tokens.border}`,
                      backgroundColor: tokens.card,
                      fontSize: 11,
                      fontWeight: 700,
                      color: toneColor,
                      lineHeight: 1.3,
                    }}
                  >
                    <BdiText text={contextTag} />
                  </span>
                )}
              </div>

              <div
                style={{
                  fontFamily: MADAR_DISPLAY_FONT,
                  fontWeight: MADAR_DISPLAY_WEIGHT,
                  fontSize: isStory ? 29 : 23,
                  lineHeight: 1.24,
                  marginTop: isStory ? 12 : 8,
                  color: tokens.ink,
                }}
              >
                <BdiText text={headline} />
              </div>

              <p
                style={{
                  fontSize: isStory ? 14.5 : 13,
                  lineHeight: isStory ? 1.68 : 1.55,
                  color: tokens.muted,
                  margin: isStory ? '12px 0 0' : '8px 0 0',
                }}
              >
                <BdiText text={body} />
              </p>
            </div>

            {/* Golden rule / key action callout card with RTL start accent rail */}
            {hasHighlight && (
              <div
                style={{
                  backgroundColor: ruleBg,
                  border: `1px solid ${tokens.border}`,
                  borderRight: `3.5px solid ${toneColor}`,
                  borderRadius: 12,
                  padding: isStory ? '16px 16px 16px 14px' : '11px 13px 11px 12px',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: isStory ? 7 : 5,
                }}
              >
                {highlightLabel && (
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 7,
                      fontSize: isStory ? 12.5 : 11.5,
                      fontWeight: 700,
                      color: toneColor,
                    }}
                  >
                    <ShieldEmblem color={toneColor} size={isStory ? 16 : 14} />
                    <span>{highlightLabel}</span>
                  </div>
                )}
                {highlightValue && (
                  <div
                    dir="rtl"
                    style={{
                      fontFamily: MADAR_DISPLAY_FONT,
                      fontWeight: MADAR_DISPLAY_WEIGHT,
                      fontSize: isStory ? 20 : 16.5,
                      lineHeight: 1.34,
                      color: tokens.ink,
                    }}
                  >
                    <BdiText text={highlightValue} />
                  </div>
                )}
              </div>
            )}

            {/* Quick facts strip */}
            {hasFacts && facts && (
              <div
                style={{
                  paddingTop: isStory ? 12 : 8,
                  borderTop: `1px solid ${tokens.border}`,
                }}
              >
                <ShareFacts items={facts} tokens={tokens} fontSize={isStory ? 12.5 : 11.5} />
              </div>
            )}
          </div>
        );
      }}
    </BrandShareFrame>
  );
});

export default AmanShareCard;
