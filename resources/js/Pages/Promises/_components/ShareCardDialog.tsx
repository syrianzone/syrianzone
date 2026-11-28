import { usePage } from '@inertiajs/react';
import ShareImageDialog from '@/Components/share/ShareImageDialog';
import type { PromiseDetailData } from '@/Domain/promises/types';
import PromiseShareCard from './PromiseShareCard';

/** The share dialog of a promise; the card itself is `PromiseShareCard`. */
export default function ShareCardDialog({ promise, open, onOpenChange }: {
    promise: PromiseDetailData;
    open: boolean;
    onOpenChange: (open: boolean) => void;
}) {
    const { seo } = usePage().props as { seo?: { canonical?: string } };
    const filename = `promise-${promise.number}.png`;

    // The canonical URL comes from the server (config('seo.base_url')), so the
    // card prints the public address even when exported from a local host.
    const shareUrl = (seo?.canonical ?? `syrian.zone/promises/${promise.number}`).replace(/^https?:\/\//, '');

    return (
        <ShareImageDialog
            open={open}
            onOpenChange={onOpenChange}
            title="صورة للمشاركة"
            description="صورة بعدّاد اليوم لنشرها على وسائل التواصل."
            filename={filename}
            shareTitle={promise.title}
            defaultFormat="square"
            previewMaxWidth={440}
            renderCard={({ themeId, cardRef }) => (
                <PromiseShareCard ref={cardRef} promise={promise} shareUrl={shareUrl} themeId={themeId} />
            )}
        />
    );
}
