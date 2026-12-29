import { useEffect } from 'react';
import { router } from '@inertiajs/react';
import { consumeQueryParams } from '@/Lib/authRedirect';
import type { SuggestionKind } from './types';

export interface AutoOpenSuggestionContext {
    kind: SuggestionKind | null;
    category: string | null;
}

/**
 * Re-opens a directory page's suggestion dialog once when the user returns
 * from Google OAuth with `?suggest=1` (and optional `&suggest_target=<id>`,
 * `&suggest_kind=add|edit`, `&suggest_category=<id>`).
 */
export function useAutoOpenSuggestion(
    onOpen: (targetId: string | null, context: AutoOpenSuggestionContext) => void,
    seedSearch?: (query: string) => void,
): void {
    useEffect(() => {
        const keys = ['suggest', 'suggest_target', 'suggest_kind', 'suggest_category'] as const;
        const { suggest, suggest_target, suggest_kind, suggest_category, q } = consumeQueryParams(
            seedSearch ? [...keys, 'q'] : keys,
            (url) => router.replace({ url, preserveState: true, preserveScroll: true }),
        );
        if (q) seedSearch?.(q);
        if (suggest === '1') {
            const kind: SuggestionKind | null =
                suggest_kind === 'add' || suggest_kind === 'edit' ? suggest_kind : null;
            onOpen(suggest_target, {
                kind,
                category: suggest_category || null,
            });
        }
        // Run once on mount to honour post-login redirect params.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
}
