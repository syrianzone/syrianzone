import { forwardRef } from 'react';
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
  facts?: string[];
  footerLabel?: string;
  badgeTone?: 'primary' | 'success' | 'destructive' | 'warning';
}

/**
 * Reusable Al-Madar share card for Aman awareness lessons, simulator results,
 * checklists, and family WhatsApp reminders.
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
    facts,
    footerLabel,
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
                ? tokens.node
                : tokens.primary;

        const hasHighlight = Boolean(highlightLabel || highlightValue);
        const hasFacts = Boolean(facts && facts.length > 0);

        return (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: isStory ? 'space-between' : 'flex-start',
              gap: isStory ? 24 : 18,
              flex: isStory ? '1 1 auto' : undefined,
            }}
          >
            {/* Eyebrow, headline & concise summary */}
            <div style={{ paddingTop: isStory ? 8 : 0 }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: isStory ? 13.5 : 12.5,
                  fontWeight: 700,
                  color: toneColor,
                }}
              >
                <ShareNode size={7} color={toneColor} />
                <span>{eyebrow}</span>
              </div>

              <div
                style={{
                  fontFamily: MADAR_DISPLAY_FONT,
                  fontWeight: MADAR_DISPLAY_WEIGHT,
                  fontSize: isStory ? 30 : 25,
                  lineHeight: 1.25,
                  marginTop: 10,
                  color: tokens.ink,
                }}
              >
                {headline}
              </div>

              <p
                style={{
                  fontSize: isStory ? 15.5 : 14,
                  lineHeight: 1.7,
                  color: tokens.muted,
                  margin: '10px 0 0',
                }}
              >
                {body}
              </p>
            </div>

            {/* Optional golden rule / score / key highlight block */}
            {hasHighlight && (
              <div
                style={{
                  borderTop: `1px solid ${tokens.border}`,
                  borderBottom: `1px solid ${tokens.border}`,
                  padding: isStory ? '16px 0' : '13px 0',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                {highlightLabel && (
                  <div
                    style={{
                      fontSize: 12.5,
                      fontWeight: 700,
                      color: toneColor,
                    }}
                  >
                    {highlightLabel}
                  </div>
                )}
                {highlightValue && (
                  <div
                    dir="auto"
                    style={{
                      fontFamily: MADAR_DISPLAY_FONT,
                      fontWeight: MADAR_DISPLAY_WEIGHT,
                      fontSize: isStory ? 21 : 18.5,
                      lineHeight: 1.35,
                      color: tokens.ink,
                    }}
                  >
                    {highlightValue}
                  </div>
                )}
              </div>
            )}

            {/* Optional quick facts row */}
            {hasFacts && facts && (
              <div
                style={{
                  paddingTop: hasHighlight ? 0 : 12,
                  borderTop: hasHighlight ? 'none' : `1px solid ${tokens.border}`,
                }}
              >
                <ShareFacts items={facts} tokens={tokens} fontSize={isStory ? 13 : 12} />
              </div>
            )}
          </div>
        );
      }}
    </BrandShareFrame>
  );
});

export default AmanShareCard;
