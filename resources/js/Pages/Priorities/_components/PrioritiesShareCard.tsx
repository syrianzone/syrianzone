import { forwardRef } from 'react';
import BrandShareFrame, { MADAR_DISPLAY_FONT, MADAR_DISPLAY_WEIGHT } from '@/Components/share/BrandShareFrame';
import type { ShareFormatChoice } from '@/Components/share/ShareImageDialog';
import type { ShareBrandTokens } from '@/Lib/theme';
import type { Topic } from '../data';

interface Props {
  topics: Topic[];
  persona: { title: string; desc?: string } | null;
  themeId: string;
  format: ShareFormatChoice;
}

const RADAR_ORDER = ['economy', 'justice', 'housing', 'security', 'politics', 'digital'];
const RADAR_LABELS: Record<string, string> = {
  economy: 'الاقتصاد',
  justice: 'العدالة',
  housing: 'الإعمار',
  security: 'الأمن',
  politics: 'السياسة',
  digital: 'الرقمنة',
};

/** The six-way allocation as a radar, labelled, in the card's own colours. */
function Radar({ topics, size, tokens }: { topics: Topic[]; size: number; tokens: ShareBrandTokens }) {
  const pad = 34; // room for the labels
  const R = size / 2 - pad;
  const c = size / 2;
  const points: Record<string, number> = Object.fromEntries(topics.map((t) => [t.id, t.points]));
  // The largest share reaches the rim, so a spread allocation is still readable.
  const max = Math.max(1, ...RADAR_ORDER.map((id) => points[id] ?? 0));
  const angle = (i: number) => (Math.PI * 2 * i) / RADAR_ORDER.length - Math.PI / 2;
  const at = (i: number, r: number) => [c + r * Math.cos(angle(i)), c + r * Math.sin(angle(i))] as const;
  const ring = (ratio: number) => RADAR_ORDER.map((_, i) => at(i, R * ratio).join(' ')).join(' L ');
  const data = RADAR_ORDER.map((id, i) => at(i, (R * (points[id] ?? 0)) / max).join(' ')).join(' L ');
  const grid = tokens.isDark ? 'rgba(238,240,255,0.16)' : 'rgba(23,26,46,0.12)';

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} xmlns="http://www.w3.org/2000/svg" style={{ display: 'block', direction: 'ltr' }}>
      {[0.5, 1].map((ratio) => (
        <path key={ratio} d={`M ${ring(ratio)} Z`} fill="none" stroke={grid} strokeWidth={1} />
      ))}
      {RADAR_ORDER.map((_, i) => {
        const [x, y] = at(i, R);
        return <line key={i} x1={c} y1={c} x2={x} y2={y} stroke={grid} strokeWidth={1} />;
      })}
      <path d={`M ${data} Z`} fill={tokens.primary} fillOpacity={0.16} stroke={tokens.primary} strokeWidth={2} strokeLinejoin="round" />
      {RADAR_ORDER.map((id, i) => {
        const [x, y] = at(i, (R * (points[id] ?? 0)) / max);
        return <rect key={id} x={x - 3.5} y={y - 3.5} width={7} height={7} rx={2} fill={tokens.node} />;
      })}
      {RADAR_ORDER.map((id, i) => {
        const [x, y] = at(i, R + 18);
        return (
          <text key={id} x={x} y={y + 4} textAnchor="middle" fontSize={11} fontWeight={600} fill={tokens.muted} fontFamily='"IBM Plex Sans Arabic", sans-serif'>
            {RADAR_LABELS[id]}
          </text>
        );
      })}
    </svg>
  );
}

/** The «أولويات سوريا» share card: the persona, the allocation radar and the top three priorities. */
const PrioritiesShareCard = forwardRef<HTMLDivElement, Props>(function PrioritiesShareCard({ topics, persona, themeId, format }, ref) {
  const isStory = format === 'story';
  const top = topics.toSorted((a, b) => b.points - a.points).slice(0, 3);

  return (
    <BrandShareFrame ref={ref} id="story-card-canvas" themeId={themeId} moduleLabel="أولويات سوريا" shareUrl="syrian.zone/priorities" format={format}>
      {(tokens) => {
        const track = tokens.isDark ? 'rgba(238,240,255,0.12)' : 'rgba(23,26,46,0.08)';
        const title = (
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: tokens.primary }}>أولوياتي لسوريا</div>
            <div style={{ fontFamily: MADAR_DISPLAY_FONT, fontWeight: MADAR_DISPLAY_WEIGHT, fontSize: isStory ? 30 : 26, lineHeight: 1.2, marginTop: 6, color: tokens.ink }}>
              {persona?.title ?? 'أولوياتي لمستقبل سوريا'}
            </div>
          </div>
        );

        return (
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: isStory ? 'space-between' : 'flex-start', gap: isStory ? 18 : 16, flex: isStory ? '1 1 auto' : undefined }}>
            {isStory ? (
              <>
                {title}
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <Radar topics={topics} size={184} tokens={tokens} />
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <div style={{ flex: '1 1 auto', minWidth: 0 }}>{title}</div>
                <Radar topics={topics} size={184} tokens={tokens} />
              </div>
            )}

            <div>
              {top.map((topic, i) => (
                <div key={topic.id} style={{ padding: isStory ? '8px 0' : '10px 0', borderTop: `1px solid ${tokens.border}` }}>
                  <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, marginBottom: 7 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, lineHeight: 1.35, color: tokens.ink }}>
                      <span style={{ fontSize: 12, fontWeight: 700, color: tokens.muted, width: 12 }}>{i + 1}</span>
                      {topic.name}
                    </span>
                    <span style={{ fontFamily: MADAR_DISPLAY_FONT, fontWeight: MADAR_DISPLAY_WEIGHT, fontSize: 18, color: tokens.primary, flexShrink: 0 }} dir="ltr">
                      {topic.points}%
                    </span>
                  </div>
                  <div style={{ position: 'relative', height: 6, borderRadius: 999, backgroundColor: track }}>
                    <div style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: `${topic.points}%`, borderRadius: 999, backgroundColor: tokens.primary }} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        );
      }}
    </BrandShareFrame>
  );
});

export default PrioritiesShareCard;
