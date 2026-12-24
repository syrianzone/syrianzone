import { forwardRef } from 'react';
import BrandShareFrame, { MADAR_DISPLAY_FONT, MADAR_DISPLAY_WEIGHT } from '@/Components/share/BrandShareFrame';
import type { ShareFormatChoice } from '@/Components/share/ShareImageDialog';
import type { ShareBrandTokens } from '@/Lib/theme';
import { INITIAL_TOPICS } from '../data';
import { agreement, pointsOf, type Plan } from '../_lib/plan';
import { pictureTile } from '../_lib/tiles';
import { PictureRosette } from './Rosette';
import { TOPIC_ICONS } from './topicIcons';

interface Props {
  mine: Plan;
  theirs: Plan;
  themeId: string;
  format: ShareFormatChoice;
}

function OwnedRosette({ owner, plan, size, tokens }: { owner: string; plan: Plan; size: number; tokens: ShareBrandTokens }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700, lineHeight: 1.4, color: tokens.ink }}>
      <PictureRosette plan={plan} size={size} tokens={tokens} />
      {owner}
    </div>
  );
}

/** Each file between the points the two gave it, the bars growing away from its name. */
function PointsFacing({ mine, theirs, rowHeight, tokens }: { mine: Plan; theirs: Plan; rowHeight: number; tokens: ShareBrandTokens }) {
  const most = Math.max(1, ...INITIAL_TOPICS.flatMap(({ id }) => [pointsOf(mine, id), pointsOf(theirs, id)]));
  const points = (plan: Plan, id: string, side: 'right' | 'left') => (
    <span style={{ fontSize: 13, fontWeight: 700, textAlign: side, color: tokens.ink }}>{pointsOf(plan, id)}</span>
  );
  const bar = (plan: Plan, id: string, towards: 'flex-start' | 'flex-end') => (
    <div style={{ display: 'flex', justifyContent: towards }}>
      <span style={{ height: 8, borderRadius: 999, width: `${(pointsOf(plan, id) / most) * 100}%`, backgroundColor: pictureTile(id, tokens.isDark) }} />
    </div>
  );

  return (
    <div>
      {INITIAL_TOPICS.map(({ id, shortName }) => {
        const Icon = TOPIC_ICONS[id];
        return (
          <div key={id} style={{ display: 'grid', gridTemplateColumns: '24px 1fr 78px 1fr 24px', alignItems: 'center', gap: 6, height: rowHeight }}>
            {points(mine, id, 'right')}
            {bar(mine, id, 'flex-end')}
            <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, fontWeight: 600, color: tokens.ink }}>
              <Icon width={15} height={15} color={pictureTile(id, tokens.isDark)} style={{ flexShrink: 0 }} />
              {shortName}
            </span>
            {bar(theirs, id, 'flex-start')}
            {points(theirs, id, 'left')}
          </div>
        );
      })}
    </div>
  );
}

/** Two finished plans in one picture, and how far they agree. */
const TwoPlansShareCard = forwardRef<HTMLDivElement, Props>(function TwoPlansShareCard({ mine, theirs, themeId, format }, ref) {
  const isStory = format === 'story';
  const percent = <span dir="ltr">{agreement(mine, theirs)}%</span>;
  const display = { fontFamily: MADAR_DISPLAY_FONT, fontWeight: MADAR_DISPLAY_WEIGHT, lineHeight: 1.2 };

  return (
    <BrandShareFrame ref={ref} id="story-card-canvas" themeId={themeId} moduleLabel="أولويات سوريا" shareUrl="syrian.zone/priorities" question="وأنت، كم تتفق معنا؟" format={format}>
      {(tokens) => {
        const size = isStory ? 146 : 134;
        const [own, other] = [{ owner: 'أنا', plan: mine }, { owner: 'من أرسل لي الرابط', plan: theirs }]
          .map((side) => <OwnedRosette key={side.owner} {...side} size={size} tokens={tokens} />);
        const heading = <div style={{ fontSize: 13, fontWeight: 700, color: tokens.primary }}>أولوياتنا لسوريا</div>;

        return (
          <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: isStory ? 14 : 10, flex: '1 1 auto' }}>
            {isStory && (
              <div>
                {heading}
                <div style={{ ...display, fontSize: 30, marginTop: 6, color: tokens.ink }}>اتفقنا على {percent}</div>
              </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              {own}
              {!isStory && (
                <div style={{ height: size, display: 'flex', flexDirection: 'column', justifyContent: 'center', textAlign: 'center' }}>
                  {heading}
                  <div style={{ fontSize: 14, fontWeight: 700, marginTop: 10, color: tokens.ink }}>اتفقنا على</div>
                  <div style={{ ...display, fontSize: 36, color: tokens.ink }}>{percent}</div>
                </div>
              )}
              {other}
            </div>
            <PointsFacing mine={mine} theirs={theirs} rowHeight={isStory ? 30 : 19} tokens={tokens} />
          </div>
        );
      }}
    </BrandShareFrame>
  );
});

export default TwoPlansShareCard;
