import { forwardRef } from 'react';
import BrandShareFrame, { MADAR_DISPLAY_FONT, MADAR_DISPLAY_WEIGHT } from '@/Components/share/BrandShareFrame';
import type { OfficialsQuizMode, OfficialsQuizStats } from '@/Domain/games/officialsApi';
import { ROUNDS, type Summary } from '../_lib/officialsQuiz';

interface OfficialsShareCardProps {
  summary: Summary;
  mode: OfficialsQuizMode;
  stats: OfficialsQuizStats | null;
  themeKey: string;
  format?: 'story' | 'square';
}

function eyebrowFor(mode: OfficialsQuizMode): string {
  if (mode === 'full') return 'نتيجتي في التحدي الكامل';
  const title = ROUNDS.find((r) => r.key === mode)?.title;
  return title ? `نتيجتي في جولة ${title}` : 'نتيجتي في وجوه الدولة';
}

/**
 * Share card for «وجوه الدولة» (/games/officials) in 9:16 story or 1:1 square:
 * score and rank as headline, per-round bars (full challenge) or answer tiles
 * (single-round practice), and two context metrics (streak + community average).
 */
const OfficialsShareCard = forwardRef<HTMLDivElement, OfficialsShareCardProps>(function OfficialsShareCard(
  { summary, mode, stats, themeKey, format = 'story' },
  ref,
) {
  const isStory = format === 'story';
  const modeStats = stats?.modes?.[mode] ?? null;
  const hasCommunityAvg = modeStats !== null && modeStats.runs > 0 && modeStats.average_percentage !== null;
  const tile = isStory ? 44 : 32;

  return (
    <BrandShareFrame
      ref={ref}
      id="officials-quiz-card-canvas"
      themeId={themeKey}
      moduleLabel="وجوه الدولة"
      shareUrl="syrian.zone/games/officials"
      format={format}
    >
      {(tokens) => {
        const metric = (label: string, value: string, note: string) => (
          <div style={{ flex: '1 1 0', minWidth: 0 }}>
            <div style={{ fontSize: 12, color: tokens.muted }}>{label}</div>
            <div
              dir="auto"
              style={{
                fontFamily: MADAR_DISPLAY_FONT,
                fontWeight: MADAR_DISPLAY_WEIGHT,
                fontSize: 22,
                lineHeight: 1.25,
                marginTop: 4,
                color: tokens.ink,
              }}
            >
              {value}
            </div>
            <div style={{ fontSize: 12, color: tokens.muted, marginTop: 2 }}>{note}</div>
          </div>
        );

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
            {/* Score and rank */}
            <div style={{ paddingTop: isStory ? 8 : 0 }}>
              <div style={{ fontSize: 13, fontWeight: 700, color: tokens.primary }}>{eyebrowFor(mode)}</div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginTop: 6 }}>
                <span
                  dir="ltr"
                  style={{
                    fontFamily: MADAR_DISPLAY_FONT,
                    fontWeight: MADAR_DISPLAY_WEIGHT,
                    fontSize: isStory ? 82 : 68,
                    lineHeight: 1,
                    color: tokens.ink,
                  }}
                >
                  {summary.correct}
                  <span style={{ fontSize: isStory ? 34 : 28, color: tokens.muted }}>/{summary.total}</span>
                </span>
                <span style={{ fontSize: 15, fontWeight: 700, color: tokens.primary }}>{summary.percentage}%</span>
              </div>
              <div
                style={{
                  fontFamily: MADAR_DISPLAY_FONT,
                  fontWeight: MADAR_DISPLAY_WEIGHT,
                  fontSize: isStory ? 30 : 25,
                  lineHeight: 1.2,
                  marginTop: isStory ? 14 : 10,
                  color: tokens.ink,
                }}
              >
                {summary.rank.title}
              </div>
              <p style={{ fontSize: 13, lineHeight: 1.55, color: tokens.muted, margin: '6px 0 0' }}>
                {summary.rank.subtitle}
              </p>
            </div>

            {/* Per-round breakdown (full challenge) or answer tiles (practice) */}
            {summary.rounds.length > 1 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: isStory ? 12 : 9 }}>
                {summary.rounds.map((r) => {
                  const roundStat = stats?.rounds?.[r.round.key] ?? null;
                  const roundAvg =
                    roundStat && roundStat.answers > 0 && roundStat.average_percentage !== null
                      ? Math.round(roundStat.average_percentage)
                      : null;
                  return (
                    <div key={r.round.key} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'baseline',
                          justifyContent: 'space-between',
                          gap: 8,
                          fontSize: 12.5,
                        }}
                      >
                        <span style={{ fontWeight: 700, color: tokens.ink }}>{r.round.title}</span>
                        <span style={{ display: 'flex', alignItems: 'baseline', gap: 8, color: tokens.muted }}>
                          {roundAvg !== null && (
                            <span style={{ fontSize: 11.5 }}>المتوسط {roundAvg}%</span>
                          )}
                          <span dir="ltr" style={{ fontWeight: 700, color: tokens.ink }}>
                            {r.correct}/{r.total}
                          </span>
                        </span>
                      </div>
                      <div
                        style={{
                          height: 6,
                          width: '100%',
                          borderRadius: 999,
                          overflow: 'hidden',
                          backgroundColor: tokens.border,
                        }}
                      >
                        <div
                          style={{
                            height: '100%',
                            width: `${r.percentage}%`,
                            borderRadius: 999,
                            backgroundColor: tokens.primary,
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div>
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: `repeat(${isStory ? 5 : Math.min(summary.outcomes.length || 1, 10)}, ${tile}px)`,
                    gap: isStory ? 10 : 6,
                    direction: 'rtl',
                  }}
                >
                  {summary.outcomes.map((ok, i) => (
                    <div
                      key={i}
                      style={{
                        width: tile,
                        height: tile,
                        borderRadius: Math.round(tile * 0.284),
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontSize: isStory ? 16 : 13,
                        fontWeight: 700,
                        backgroundColor: ok ? tokens.success : 'transparent',
                        border: ok ? 'none' : `1.5px solid ${tokens.destructive}`,
                        boxSizing: 'border-box',
                        color: ok ? tokens.ground : tokens.destructive,
                      }}
                    >
                      {ok ? '✓' : '✕'}
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 14, marginTop: 10, fontSize: 12, color: tokens.muted }}>
                  <span>✓ إجابة صحيحة</span>
                  <span>✕ فاتتني</span>
                </div>
              </div>
            )}

            {/* Context metrics */}
            <div style={{ display: 'flex', gap: 18, paddingTop: 14, borderTop: `1px solid ${tokens.border}` }}>
              {metric('أطول سلسلة', String(summary.bestStreak), 'إجابات متتالية')}
              <span aria-hidden="true" style={{ width: 1, alignSelf: 'stretch', backgroundColor: tokens.border }} />
              {hasCommunityAvg
                ? metric(
                    'متوسط المشاركين',
                    `${Math.round(modeStats.average_percentage!)}%`,
                    `${modeStats.runs.toLocaleString('en-US')} محاولة`,
                  )
                : metric('نسبة الدقّة', `${summary.percentage}%`, `${summary.correct} من ${summary.total}`)}
            </div>
          </div>
        );
      }}
    </BrandShareFrame>
  );
});

export default OfficialsShareCard;
