import { forwardRef } from 'react';
import type { AxisId, Spectrum } from '@/Domain/compass/types';
import { AXES } from '@/Domain/compass/axes';
import { axisDisplay } from '@/Domain/compass/axisDisplay';
import SpectrumIcon from '@/Domain/compass/SpectrumIcon';
import BrandShareFrame, { MADAR_DISPLAY_FONT, MADAR_DISPLAY_WEIGHT, ShareNode } from '@/Components/share/BrandShareFrame';

interface Props {
  spectrum: Spectrum | null;
  axes: Partial<Record<AxisId, number | null>>;
  themeKey: string;
  format?: 'story' | 'square';
}

/**
 * Share card for a Syria Compass result (9:16 story or 1:1 square): the
 * spectrum as the headline, then the four axes the result leans on most,
 * each drawn as a bar from the centre with the leaning side in bold.
 */
const CompassShareCard = forwardRef<HTMLDivElement, Props>(function CompassShareCard(
  { spectrum, axes, themeKey, format = 'story' },
  ref,
) {
  const isStory = format === 'story';

  const topAxes = [...AXES]
    .filter((a) => axes[a.id] != null)
    .sort((a, b) => Math.abs((axes[b.id] as number) ?? 0) - Math.abs((axes[a.id] as number) ?? 0))
    .slice(0, 4);
  const displayAxes = topAxes.length > 0 ? topAxes : AXES.slice(0, 4);

  return (
    <BrandShareFrame ref={ref} id="compass-card-canvas" themeId={themeKey} moduleLabel="بوصلة سوريا" shareUrl="syrian.zone/compass" format={format}>
      {(tokens) => {
        const track = tokens.isDark ? 'rgba(238,240,255,0.12)' : 'rgba(23,26,46,0.08)';

        return (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              justifyContent: isStory ? 'space-between' : 'flex-start',
              gap: isStory ? 28 : 22,
              flex: isStory ? '1 1 auto' : undefined,
            }}
          >
            {/* The result */}
            <div style={{ paddingTop: isStory ? 18 : 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: tokens.primary, fontSize: 13, fontWeight: 700 }}>
                <SpectrumIcon name={spectrum?.icon} className="h-4 w-4" />
                <span>نتيجتي في البوصلة</span>
              </div>
              <div
                style={{
                  fontFamily: MADAR_DISPLAY_FONT,
                  fontWeight: MADAR_DISPLAY_WEIGHT,
                  fontSize: isStory ? 44 : 38,
                  lineHeight: 1.15,
                  marginTop: 10,
                  color: tokens.ink,
                }}
              >
                {spectrum?.name ?? 'نتيجتي السياسية'}
              </div>
              {spectrum?.short && (
                <p style={{ fontSize: isStory ? 14 : 13.5, lineHeight: 1.65, color: tokens.muted, margin: '10px 0 0' }}>{spectrum.short}</p>
              )}
            </div>

            {/* The four axes it leans on most */}
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: 12, fontWeight: 700, color: tokens.muted, marginBottom: 4 }}>أبرز المحاور</div>
              {displayAxes.map((a) => {
                const raw = axes[a.id];
                const has = raw != null;
                const val = has ? (raw as number) : 0;
                const { leftLabel, rightLabel, positiveOnLeft } = axisDisplay(a);
                const pct = Math.min(Math.abs(val), 1) * 50;
                const fillOnLeft = (val >= 0) === positiveOnLeft;
                const leaning = has && pct > 0;

                return (
                  <div key={a.id} style={{ padding: isStory ? '13px 0' : '11px 0', borderTop: `1px solid ${tokens.border}` }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 12.5, marginBottom: 9 }}>
                      <span style={{ fontWeight: leaning && !fillOnLeft ? 700 : 400, color: leaning && !fillOnLeft ? tokens.ink : tokens.muted }}>{rightLabel}</span>
                      <span style={{ fontWeight: leaning && fillOnLeft ? 700 : 400, color: leaning && fillOnLeft ? tokens.ink : tokens.muted }}>{leftLabel}</span>
                    </div>
                    <div style={{ position: 'relative', height: 6, borderRadius: 999, backgroundColor: track }}>
                      {leaning && (
                        <div
                          style={{
                            position: 'absolute',
                            top: 0,
                            bottom: 0,
                            borderRadius: 999,
                            backgroundColor: tokens.primary,
                            ...(fillOnLeft ? { right: '50%', width: `${pct}%` } : { left: '50%', width: `${pct}%` }),
                          }}
                        />
                      )}
                      <ShareNode size={10} color={tokens.node} style={{ position: 'absolute', left: 'calc(50% - 5px)', top: -2, boxShadow: `0 0 0 2px ${tokens.ground}` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      }}
    </BrandShareFrame>
  );
});

export default CompassShareCard;
