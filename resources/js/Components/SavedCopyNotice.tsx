import { useEffect, useState } from 'react';
import { usePage } from '@inertiajs/react';
import { Button } from '@/Components/ui/button';
import { formatGregorianSyrianShort, formatSyrianClock } from '@/Lib/syrian-date';

/** What the strip says for the date the service worker put into the page's data. */
export function savedCopyText(savedAt: string): string {
    const date = new Date(savedAt);
    if (Number.isNaN(date.getTime())) return 'نسخة محفوظة على جهازك';
    const instant = date.toISOString();
    return `نسخة محفوظة من ${formatGregorianSyrianShort(instant)}، ${formatSyrianClock(instant)}`;
}

/**
 * Says that the page on screen is the copy saved on this device, and from when.
 * `public/sw.js` opens it when there is no internet or the network hangs. The
 * next page that comes from the network has no `savedCopyAt`, so the strip leaves.
 */
export default function SavedCopyNotice() {
    const { savedCopyAt } = usePage().props;
    // The server's HTML has no strip: it is added once the page has mounted.
    const [mounted, setMounted] = useState(false);
    useEffect(() => setMounted(true), []);

    if (!mounted || savedCopyAt === undefined) return null;

    return (
        <div role="status" className="border-b border-border bg-muted text-foreground">
            <div className="mx-auto flex w-full max-w-[76rem] items-center justify-between gap-3 px-4 py-1 text-xs sm:text-sm md:px-8">
                <span>{savedCopyText(savedCopyAt)}</span>
                <Button type="button" variant="ghost" size="sm" className="h-9 shrink-0" onClick={() => window.location.reload()}>
                    تحديث
                </Button>
            </div>
        </div>
    );
}
