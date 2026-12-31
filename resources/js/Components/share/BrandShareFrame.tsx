import React, { forwardRef } from 'react';
import Logo from '@/Components/brand/Logo';
import { resolveShareBrandTokens, type ShareBrandTokens } from '@/Lib/theme';

export const MADAR_DISPLAY_FONT = '"Beiruti", "IBM Plex Sans Arabic", sans-serif';
export const MADAR_BODY_FONT = '"IBM Plex Sans Arabic", sans-serif';
export const MADAR_MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
/** Beiruti ships one weight (750) declared as 700–800; asking for more would make the browser fake it. */
export const MADAR_DISPLAY_WEIGHT = 800;

export type ShareFrameFormat = 'story' | 'square' | 'landscape' | 'auto';

export interface BrandShareFrameProps {
  /** 'nili' (light), 'nili-night' (dark), or any app theme id. */
  themeId: string;
  /** The section the card comes from, set after the logo (e.g. 'عداد الوعود', 'بوصلة سوريا'). */
  moduleLabel: string;
  /** Public address shown in the footer (e.g. 'syrian.zone/compass'). */
  shareUrl: string;
  /** One optional fact on the footer's start side (a date, a count). The logo already names the site. */
  footerLabel?: string;
  /** A question to whoever sees the picture, set large beside the address in place of `footerLabel`. */
  question?: string;
  /** Layout preset controlling dimensions and safe-zone padding. */
  format?: ShareFrameFormat;
  /** Lock `square` format to an exact 1:1 viewport (`height === width`) with compact chrome. */
  fixedSquare?: boolean;
  /** Override frame width in CSS pixels. */
  width?: number;
  /** Colours other than the brand's own two sets: a game's result wears the colours of its table. */
  colours?: Partial<ShareBrandTokens>;
  /** Optional DOM id used by exportElementAsPng for isolated capture. */
  id?: string;
  /** Optional render-prop or plain ReactNode children. */
  children: React.ReactNode | ((tokens: ShareBrandTokens) => React.ReactNode);
}

/**
 * The saffron rounded square of the «المدار» mark (corner ratio 0.284): the
 * one ornament share images use, as a bullet, separator, marker or tile.
 */
export function ShareNode({ size = 7, color, style }: { size?: number; color: string; style?: React.CSSProperties }) {
  return (
    <span
      aria-hidden="true"
      style={{
        display: 'inline-block',
        flexShrink: 0,
        width: size,
        height: size,
        borderRadius: Math.max(1, Math.round(size * 0.284 * 10) / 10),
        backgroundColor: color,
        ...style,
      }}
    />
  );
}

/** Short facts separated by nodes, like the site's breadcrumbs: «الوعد رقم 9 ▪ الرواتب والأجور». */
export function ShareFacts({ items, tokens, fontSize = 12.5 }: { items: React.ReactNode[]; tokens: ShareBrandTokens; fontSize?: number }) {
  const shown = items.filter((item) => item !== null && item !== undefined && item !== false && item !== '');
  return (
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, fontSize, lineHeight: 1.5, color: tokens.muted }}>
      {shown.map((item, i) => (
        <React.Fragment key={i}>
          {i > 0 && <ShareNode size={5} color={tokens.node} />}
          <span>{item}</span>
        </React.Fragment>
      ))}
    </div>
  );
}

/**
 * Shared «المدار» frame for every client-side share image, in the same
 * language as the server-drawn link previews (`scripts/og/lib/cards.mjs`):
 * - flat paper (نيلي) or indigo night (ليل نيلي) ground, no rails or chips
 * - the logo in the start corner with the section after a hairline
 * - a hairline footer with the public address
 *
 * All colours are inline hex/rgb so `html2canvas-pro` reproduces them faithfully.
 */
const BrandShareFrame = forwardRef<HTMLDivElement, BrandShareFrameProps>(function BrandShareFrame(
  { themeId, moduleLabel, shareUrl, footerLabel, question, format = 'square', fixedSquare = false, width, colours, id, children },
  ref,
) {
  const tokens = { ...resolveShareBrandTokens(themeId), ...colours };
  const isStory = format === 'story';
  const isLandscape = format === 'landscape';
  const isFixedSquare = format === 'square' && fixedSquare;

  const frameWidth = width ?? (isStory ? 360 : isLandscape ? 680 : format === 'square' ? 440 : 480);
  const inset = isFixedSquare ? 22 : 26;

  const frameStyle: React.CSSProperties = {
    width: frameWidth,
    ...(isStory
      ? { height: 640 }
      : isFixedSquare
        ? { height: frameWidth }
        : format === 'square'
          ? { minHeight: 440 }
          : {}),
    position: 'relative',
    overflow: 'hidden',
    display: 'flex',
    flexDirection: 'column',
    gap: isStory ? 24 : isFixedSquare ? 12 : 22,
    padding: isStory
      ? `30px ${inset}px 24px`
      : isFixedSquare
        ? `18px ${inset}px 16px`
        : `24px ${inset}px 20px`,
    backgroundColor: tokens.ground,
    color: tokens.ink,
    fontFamily: MADAR_BODY_FONT,
    direction: 'rtl',
    textAlign: 'right',
    boxSizing: 'border-box',
  };

  return (
    <div ref={ref} id={id} dir="rtl" data-theme={tokens.themeId} data-scheme={tokens.isDark ? 'dark' : 'light'} style={frameStyle}>
      {/* The logo, a hairline, then the section: «المساحة السورية | بوصلة سوريا» */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <Logo
          variant="lockup"
          title=""
          colors={{ ink: tokens.ink, orbit: tokens.orbit, bowl: tokens.bowl, node: tokens.node }}
          style={{ height: isFixedSquare ? 26 : 30, width: 'auto', display: 'block', flexShrink: 0 }}
        />
        <span aria-hidden="true" style={{ width: 1, height: 20, backgroundColor: tokens.border, flexShrink: 0 }} />
        <span style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.3, color: tokens.muted, whiteSpace: 'nowrap' }}>
          {moduleLabel}
        </span>
      </div>

      <div style={{ flex: '1 1 auto', display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: 0 }}>
        {typeof children === 'function' ? children(tokens) : children}
      </div>

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
          paddingTop: isFixedSquare ? 10 : 12,
          borderTop: `1px solid ${tokens.border}`,
          fontSize: 12,
          color: tokens.muted,
        }}
      >
        {question ? (
          <span style={{ fontFamily: MADAR_DISPLAY_FONT, fontWeight: MADAR_DISPLAY_WEIGHT, fontSize: 19, lineHeight: '24px', color: tokens.ink }}>{question}</span>
        ) : (
          <span style={{ fontWeight: 600 }}>{footerLabel}</span>
        )}
        <span dir="ltr" style={{ fontWeight: 600, letterSpacing: 0.2 }}>
          {shareUrl}
        </span>
      </div>
    </div>
  );
});

export default BrandShareFrame;
