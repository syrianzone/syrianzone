import { forwardRef } from 'react';
import BrandShareFrame, { MADAR_DISPLAY_FONT, MADAR_DISPLAY_WEIGHT } from '@/Components/share/BrandShareFrame';
import type { ShareFormatChoice } from '@/Components/share/ShareImageDialog';
import type { ShareBrandTokens } from '@/Lib/theme';
import { INITIAL_TOPICS, type Topic } from '../data';
import { personaOf, pointsOf, type Plan } from '../_lib/plan';
import { pictureTile } from '../_lib/tiles';
import { PictureRosette } from './Rosette';
import { TOPIC_ICONS } from './topicIcons';

interface Props {
  plan: Plan;
  themeId: string;
  format: ShareFormatChoice;
}

function FileIcon({ topic, size, tokens }: { topic: Topic; size: number; tokens: ShareBrandTokens }) {
  const Icon = TOPIC_ICONS[topic.id];
  return <Icon width={size} height={size} color={pictureTile(topic.id, tokens.isDark)} style={{ flexShrink: 0 }} />;
}

/** One of the three leading files: its icon, full name, points and bar. */
function LeadingFile({ topic, points, tokens }: { topic: Topic; points: number; tokens: ShareBrandTokens }) {
  const track = tokens.isDark ? 'rgba(238,240,255,0.12)' : 'rgba(23,26,46,0.08)';
  return (
    <div style={{ padding: '8px 0', borderTop: `1px solid ${tokens.border}` }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 6 }}>
        <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, lineHeight: 1.35, color: tokens.ink }}>
          <FileIcon topic={topic} size={16} tokens={tokens} />
          {topic.name}
        </span>
        <span style={{ fontFamily: MADAR_DISPLAY_FONT, fontWeight: MADAR_DISPLAY_WEIGHT, fontSize: 18, lineHeight: '22px', color: tokens.ink, flexShrink: 0 }} dir="ltr">
          {points}%
        </span>
      </div>
      <div style={{ position: 'relative', height: 6, borderRadius: 999, backgroundColor: track }}>
        <div style={{ position: 'absolute', top: 0, bottom: 0, right: 0, width: `${points}%`, borderRadius: 999, backgroundColor: pictureTile(topic.id, tokens.isDark) }} />
      </div>
    </div>
  );
}

/** The «أولويات سوريا» share card: the persona, the rosette and every file it was given to, the first three in full. */
const PrioritiesShareCard = forwardRef<HTMLDivElement, Props>(function PrioritiesShareCard({ plan, themeId, format }, ref) {
  const isStory = format === 'story';
  const ranked = INITIAL_TOPICS.filter((topic) => pointsOf(plan, topic.id) > 0)
    .toSorted((a, b) => pointsOf(plan, b.id) - pointsOf(plan, a.id));
  const others = ranked.slice(3);

  return (
    <BrandShareFrame ref={ref} id="story-card-canvas" themeId={themeId} moduleLabel="أولويات سوريا" shareUrl="syrian.zone/priorities" question="وأنت، كيف توزّع 100 نقطة؟" format={format}>
      {(tokens) => {
        const title = (
          <div>
            <div style={{ fontSize: 13, fontWeight: 700, color: tokens.primary }}>أولوياتي لسوريا</div>
            <div style={{ fontFamily: MADAR_DISPLAY_FONT, fontWeight: MADAR_DISPLAY_WEIGHT, fontSize: isStory ? 28 : 26, lineHeight: 1.2, marginTop: 6, color: tokens.ink }}>
              {personaOf(plan)?.title ?? 'أولوياتي لمستقبل سوريا'}
            </div>
          </div>
        );

        return (
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: isStory ? 'space-between' : 'flex-start', gap: 14, flex: isStory ? '1 1 auto' : undefined }}>
            {isStory ? (
              <>
                {title}
                <div style={{ display: 'flex', justifyContent: 'center' }}>
                  <PictureRosette plan={plan} size={176} tokens={tokens} />
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
                <div style={{ flex: '1 1 auto', minWidth: 0 }}>{title}</div>
                <PictureRosette plan={plan} size={176} tokens={tokens} />
              </div>
            )}

            <div>
              {ranked.slice(0, 3).map((topic) => (
                <LeadingFile key={topic.id} topic={topic} points={pointsOf(plan, topic.id)} tokens={tokens} />
              ))}
              {others.length > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 10, borderTop: `1px solid ${tokens.border}`, fontSize: 13, fontWeight: 600, lineHeight: '20px', color: tokens.ink }}>
                  {others.map((topic) => (
                    <span key={topic.id} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <FileIcon topic={topic} size={15} tokens={tokens} />
                      {topic.shortName}
                      <span dir="ltr">{pointsOf(plan, topic.id)}%</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        );
      }}
    </BrandShareFrame>
  );
});

export default PrioritiesShareCard;
