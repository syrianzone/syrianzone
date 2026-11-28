import { forwardRef } from 'react';
import BrandShareFrame, { MADAR_DISPLAY_FONT, MADAR_DISPLAY_WEIGHT, ShareFacts } from '@/Components/share/BrandShareFrame';
import Countdown from './Countdown';
import SpeakerAvatar from '@/Domain/promises/SpeakerAvatar';
import StateBadge from '@/Domain/promises/StateBadge';
import { formatDate } from '@/Domain/promises/format';
import type { PromiseDetailData } from '@/Domain/promises/types';

interface Props {
    promise: PromiseDetailData;
    /** Public address printed on the card. */
    shareUrl: string;
    themeId: string;
}

/**
 * Square share card of one promise with today's live count, rendered in the
 * browser so the counter is never stale. Reads like the promise's link
 * preview: status and facts, the promise as the headline, who made it, then
 * the count.
 *
 * Nothing inside the captured node uses `truncate`: html2canvas lays out
 * ellipsised RTL text wrongly and clips Arabic names.
 */
const PromiseShareCard = forwardRef<HTMLDivElement, Props>(function PromiseShareCard({ promise, shareUrl, themeId }, ref) {
    const coSpeakers = promise.coSpeakers ?? [];
    const allSpeakers = [promise.speaker, ...coSpeakers];
    const speakerNames = allSpeakers.map((s) => s.name).filter(Boolean).join(' و');
    const speakerTitles = allSpeakers.map((s) => s.title).filter(Boolean).join(' · ');
    const sector = promise.sector && promise.sector.id !== 'other' ? promise.sector.label : null;
    const when = promise.deadlineDate ? `الموعد ${formatDate(promise.deadlineDate)}` : `أُطلق ${formatDate(promise.statementDate)}`;

    return (
        <BrandShareFrame
            ref={ref}
            id={`promise-share-${promise.number}`}
            themeId={themeId}
            moduleLabel="عداد الوعود"
            shareUrl={shareUrl}
            footerLabel={when}
            format="square"
        >
            {(tokens) => (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 16, color: tokens.ink }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
                        <StateBadge state={promise.state} keptLate={promise.keptLate} />
                        <ShareFacts tokens={tokens} items={[`الوعد رقم ${promise.number}`, sector]} />
                    </div>

                    <p style={{ fontFamily: MADAR_DISPLAY_FONT, fontWeight: MADAR_DISPLAY_WEIGHT, fontSize: 27, lineHeight: 1.3, color: tokens.ink, margin: 0 }}>
                        {promise.title}
                    </p>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                            {allSpeakers.map((s, idx) => (
                                <SpeakerAvatar
                                    key={s.id ?? idx}
                                    name={s.name}
                                    image={s.image}
                                    size={40}
                                    className={idx > 0 ? 'ring-2 ring-card -ms-2.5' : undefined}
                                />
                            ))}
                        </div>
                        <div style={{ minWidth: 0 }}>
                            <p style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.35, color: tokens.ink, margin: 0 }}>{speakerNames}</p>
                            {speakerTitles && <p style={{ fontSize: 12, lineHeight: 1.45, color: tokens.muted, margin: '1px 0 0' }}>{speakerTitles}</p>}
                        </div>
                    </div>

                    <div style={{ borderTop: `1px solid ${tokens.border}`, paddingTop: 16 }}>
                        <Countdown
                            state={promise.state}
                            counter={promise.counter}
                            deadlineDate={promise.deadlineDate}
                            statementDate={promise.statementDate}
                            size="lg"
                        />
                    </div>
                </div>
            )}
        </BrandShareFrame>
    );
});

export default PromiseShareCard;
