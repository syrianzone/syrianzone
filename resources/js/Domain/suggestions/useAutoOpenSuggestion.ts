import { useEffect } from 'react';
import { router } from '@inertiajs/react';
import { consumeQueryParams } from '@/Lib/authRedirect';

/**
 * Re-opens a directory page's suggestion dialog once when the user returns
 * from Google OAuth with `?suggest=1` (and optional `&suggest_target=<id>`).
 */
export function useAutoOpenSuggestion(
    onOpen: (targetId: string | null) => void,
): void {
    useEffect(() => {
        const { suggest, suggest_target } = consumeQueryParams(
            ['suggest', 'suggest_target'],
            (url) => router.replace({ url, preserveState: true, preserveScroll: true }),
        );
        if (suggest === '1') {
            onOpen(suggest_target);
        }
        // Run once on mount to honour post-login redirect params.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
}
