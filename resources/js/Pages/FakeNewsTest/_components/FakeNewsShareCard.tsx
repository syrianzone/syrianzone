import { forwardRef } from 'react';
import type { FakeNewsStats, RoundSummary } from '@/Domain/fakenewstest/types';
import BrandShareFrame, { MADAR_DISPLAY_FONT, MADAR_DISPLAY_WEIGHT } from '@/Components/share/BrandShareFrame';

interface FakeNewsShareCardProps {
  summary: RoundSummary;
  stats: FakeNewsStats | null;
  themeKey: string;
  format?: 'story' | 'square';
}

/**
 * Share card for a «هل تميّزها؟» round (9:16 story or 1:1 square): the score
 * and rank as the headline, the round itself as a strip of answer tiles in
 * the brand node's shape, and two numbers that put the score in context.
 */
const FakeNewsShareCard = forwardRef<HTMLDivElement, FakeNewsShareCardProps>(function FakeNewsShareCard(
  { summary, stats, themeKey, format = 'story' },
  ref,
) {
  const isStory = format === 'story';
  const bestCategory = summary.byCategory.length > 0 ? [...summary.byCategory].sort((a, b) => b.accuracyPct - a.accuracyPct)[0] : null;
  const hasCommunityAvg = stats !== null && stats.average_score !== null && stats.total_runs > 0;
  const tile = isStory ? 38 : 26;

  return (
    <BrandShareFrame ref={ref} id="fakenewstest-card-canvas" themeId={themeKey} moduleLabel="هل تميّزها؟" shareUrl="syrian.zone/games/fakenews" format={format}>
      {(tokens) => {
        const metric = (label: string, value: string, note: string) => (
          <div style={{ flex: '1 1 0', minWidth: 0 }}>
            <div style={{ fontSize: 12, color: tokens.muted }}>{label}</div>
            <div
              dir="auto"
              style={{ fontFamily: MADAR_DISPLAY_FONT, fontWeight: MADAR_DISPLAY_WEIGHT, fontSize: 22, lineHeight: 1.25, marginTop: 4, color: tokens.ink }}
            >
              {value}
            </div>
            <div style={{ fontSize: 12, color: tokens.muted, marginTop: 2 }}>{note}</div>
          </div>
        );

        return (
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: isStory ? 'space-between' : 'flex-start', gap: isStory ? 28 : 20, flex: isStory ? '1 1 auto' : undefined }}>
            {/* Score and rank */}
            <div style={{ paddingTop: isStory ? 12 : 0 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: tokens.primary }}>نتيجتي في اختبار الأخبار الكاذبة</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginTop: 6 }}>
                <span dir="ltr" style={{ fontFamily: MADAR_DISPLAY_FONT, fontWeight: MADAR_DISPLAY_WEIGHT, fontSize: isStory ? 88 : 72, lineHeight: 1, color: tokens.ink }}>
                  {summary.score}
                  <span style={{ fontSize: isStory ? 36 : 30, color: tokens.muted }}>/{summary.total}</span>
                </span>
                <span style={{ fontSize: 15, fontWeight: 700, color: tokens.primary }}>{summary.percentage}%</span>
              </div>
              <div style={{ fontFamily: MADAR_DISPLAY_FONT, fontWeight: MADAR_DISPLAY_WEIGHT, fontSize: isStory ? 32 : 28, lineHeight: 1.2, marginTop: isStory ? 16 : 12, color: tokens.ink }}>
                {summary.rank.title}
              </div>
              <p style={{ fontSize: 13.5, lineHeight: 1.6, color: tokens.muted, margin: '6px 0 0' }}>{summary.rank.subtitle}</p>
            </div>

            {/* The round, claim by claim */}
            <div>
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${isStory ? 6 : 12}, ${tile}px)`, gap: isStory ? 8 : 6, direction: 'rtl' }}>
                {summary.orderedResults.map((item) => (
                  <div
                    key={item.claim.id}
                    style={{
                      width: tile,
                      height: tile,
                      borderRadius: Math.round(tile * 0.284),
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: isStory ? 15 : 12,
                      fontWeight: 700,
                      backgroundColor: item.correct ? tokens.success : 'transparent',
                      border: item.correct ? 'none' : `1.5px solid ${tokens.destructive}`,
                      boxSizing: 'border-box',
                      color: item.correct ? tokens.ground : tokens.destructive,
                    }}
                  >
                    {item.correct ? '✓' : '✕'}
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 14, marginTop: 10, fontSize: 12, color: tokens.muted }}>
                <span>✓ ميّزتها</span>
                <span>✕ فاتتني</span>
              </div>
            </div>

            {/* Context */}
            <div style={{ display: 'flex', gap: 18, paddingTop: 14, borderTop: `1px solid ${tokens.border}` }}>
              {bestCategory && metric('أقوى محور', bestCategory.label, `${bestCategory.correct} من ${bestCategory.total}`)}
              {bestCategory && <span aria-hidden="true" style={{ width: 1, alignSelf: 'stretch', backgroundColor: tokens.border }} />}
              {hasCommunityAvg
                ? metric('متوسّط المشاركين', `${stats.average_score!.toFixed(1)} من ${summary.total}`, `${stats.total_runs} جولة`)
                : metric('نسبة الدقّة', `${summary.percentage}%`, `${summary.score} إجابة صحيحة`)}
            </div>
          </div>
        );
      }}
    </BrandShareFrame>
  );
});

export default FakeNewsShareCard;
