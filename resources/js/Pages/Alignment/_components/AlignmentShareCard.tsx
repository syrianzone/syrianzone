import { forwardRef } from 'react';
import BrandShareFrame, { MADAR_DISPLAY_FONT, MADAR_DISPLAY_WEIGHT, ShareFacts } from '@/Components/share/BrandShareFrame';

interface Props {
    axes: { left: string; right: string; top: string; bottom: string };
    /** PNG of the drawn compass, taken from the page's canvas. */
    compassSnapshotUrl: string | null;
    themeId: string;
}

/** The custom political compass framed for sharing: its two axes as the caption, the drawing itself. */
const AlignmentShareCard = forwardRef<HTMLDivElement, Props>(function AlignmentShareCard({ axes, compassSnapshotUrl, themeId }, ref) {
    return (
        <BrandShareFrame ref={ref} id="alignment-share-card" themeId={themeId} moduleLabel="مولّد البوصلة" shareUrl="syrian.zone/alignment" format="auto" width={460}>
            {(tokens) => (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                    <div>
                        <div style={{ fontFamily: MADAR_DISPLAY_FONT, fontWeight: MADAR_DISPLAY_WEIGHT, fontSize: 28, lineHeight: 1.2, color: tokens.ink }}>البوصلة السياسية</div>
                        <div style={{ marginTop: 6 }}>
                            <ShareFacts tokens={tokens} items={[`${axes.right} – ${axes.left}`, `${axes.top} – ${axes.bottom}`]} />
                        </div>
                    </div>
                    {compassSnapshotUrl && (
                        <img
                            src={compassSnapshotUrl}
                            alt="البوصلة السياسية"
                            style={{ width: '100%', height: 'auto', display: 'block', borderRadius: 10, border: `1px solid ${tokens.border}` }}
                        />
                    )}
                </div>
            )}
        </BrandShareFrame>
    );
});

export default AlignmentShareCard;
