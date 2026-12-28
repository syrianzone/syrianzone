/**
 * Build a safe `/auth/google?redirect=...` URL that returns the user to the
 * current page (or an explicit relative path) after Google sign-in.
 */
export function googleLoginHref(redirectPath?: string | null): string {
    const raw =
        redirectPath !== undefined && redirectPath !== null && redirectPath !== ''
            ? redirectPath
            : typeof window !== 'undefined'
              ? window.location.pathname + window.location.search
              : '/';

    // Mirror AuthController's open-redirect guard: only relative single-slash paths.
    const safePath = raw.startsWith('/') && !raw.startsWith('//') ? raw : '/';

    return `/auth/google?redirect=${encodeURIComponent(safePath)}`;
}

/**
 * Append query parameters to a relative path (preserving existing params) for
 * post-login modal auto-reopen redirects.
 */
export function appendQueryParams(
    path: string | null | undefined,
    params: Record<string, string | null | undefined>,
): string {
    const base =
        path && path.startsWith('/') && !path.startsWith('//')
            ? path
            : typeof window !== 'undefined'
              ? window.location.pathname + window.location.search
              : '/';

    const [pathname, existingQuery = ''] = base.split('?');
    const search = new URLSearchParams(existingQuery);

    for (const [key, value] of Object.entries(params)) {
        if (value !== null && value !== undefined && value !== '') {
            search.set(key, value);
        }
    }

    const qs = search.toString();
    return qs ? `${pathname}?${qs}` : pathname;
}

/**
 * Read and remove one or more query params from `window.location.search` via
 * `history.replaceState`, so returning from Google OAuth reopens a modal once
 * without re-triggering on reload.
 */
export function consumeQueryParams<K extends string>(
    keys: readonly K[],
    replaceUrl = (url: string) => window.history.replaceState(window.history.state, '', url),
): Record<K, string | null> {
    const result = Object.fromEntries(keys.map((k) => [k, null])) as Record<K, string | null>;
    if (typeof window === 'undefined') return result;

    const search = new URLSearchParams(window.location.search);
    let changed = false;

    for (const key of keys) {
        if (search.has(key)) {
            result[key] = search.get(key);
            search.delete(key);
            changed = true;
        }
    }

    if (changed) {
        const qs = search.toString();
        const nextUrl = `${window.location.pathname}${qs ? `?${qs}` : ''}${window.location.hash}`;
        replaceUrl(nextUrl);
    }

    return result;
}

const SIGN_IN_ERRORS = new Map([
    ['auth_failed', 'تعذّر تسجيل الدخول. حاول مجدداً.'],
    ['account_deleted', 'حُذف هذا الحساب، ولا يمكن الدخول إليه.'],
    ['banned', 'تم حظر حسابك.'],
]);

/** What to tell a reader whose sign-in AuthController refused; null for any other `?error=`. */
export function signInErrorMessage(code: string | null): string | null {
    return SIGN_IN_ERRORS.get(code ?? '') ?? null;
}
