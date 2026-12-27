import { useEffect, useState } from 'react';
import { Button } from '@/Components/ui/button';
import { formatGregorianSyrianShort, formatSyrianClock } from '@/Lib/syrian-date';

/** What the strip says for the date the service worker marked on `<html>`. */
export function savedCopyText(savedAt: string): string {
    const date = new Date(savedAt);
    if (Number.isNaN(date.getTime())) return 'نسخة محفوظة على جهازك';
    const instant = date.toISOString();
    return `نسخة محفوظة من ${formatGregorianSyrianShort(instant)}، ${formatSyrianClock(instant)}`;
}

/**
 * Says that the page on screen is the copy saved on this device, and from when.
 * `public/sw.js` opens it when there is no internet or the network hangs. The
 * strip leaves with the page: the next one comes from the network.
 */
export default function SavedCopyNotice({ path }: { path: string }) {
    const [copy, setCopy] = useState<{ path: string; savedAt: string } | null>(null);

    useEffect(() => {
        const { savedAt } = document.documentElement.dataset;
        // The page's own path, not the address bar's: without internet another saved page can stand in.
        if (savedAt !== undefined) setCopy({ path, savedAt });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    useEffect(() => {
        setCopy((current) => (current && current.path !== path ? null : current));
    }, [path]);

    if (!copy) return null;

    return (
        <div role="status" className="border-b border-border bg-muted text-foreground">
            <div className="mx-auto flex w-full max-w-[76rem] items-center justify-between gap-3 px-4 py-1 text-xs sm:text-sm md:px-8">
                <span>{savedCopyText(copy.savedAt)}</span>
                <Button type="button" variant="ghost" size="sm" className="h-9 shrink-0" onClick={() => window.location.reload()}>
                    تحديث
                </Button>
            </div>
        </div>
    );
}
