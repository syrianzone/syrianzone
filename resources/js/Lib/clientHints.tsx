import { createContext, useContext, type ReactNode } from 'react';
import themeData from '../../data/themes.json';

/**
 * What the browser will render with, as the server read it from the request
 * (App\Support\ClientHints, shared as the `client` page prop): the platform from
 * the user agent, the theme and font preferences from the cookies that mirror
 * localStorage.
 *
 * Why it exists: SSR cannot read `navigator` or localStorage, so a hook like
 * `useIsMac()` used to return a fixed guess on the server. The server HTML
 * showed the guess ("Ctrl K", the default theme swatch), and React replaced it
 * with the real value right after hydration: a blink on every full load. Hooks
 * that read browser-only state use these hints as their `useSyncExternalStore`
 * server snapshot instead, so the server renders what the browser will.
 *
 * Only the first page's hints are used: the server snapshot only matters for
 * the server render and the hydrating render, and both see the first page.
 */
export interface ClientHints {
    platform: 'mac' | 'other';
    /** A phone, per the user agent: the server's guess at a narrow viewport. */
    mobile: boolean;
    /** The stored theme preference: `'system'` or a registry id. */
    theme: string;
    /** The stored font preference, or the visitor's cohort default. */
    font: string;
    syrianIp: boolean;
}

/** The guesses used before the server sent hints (and in tests). */
export const DEFAULT_CLIENT_HINTS: ClientHints = {
    platform: 'other',
    mobile: false,
    theme: themeData.theme.system,
    font: themeData.font.defaults.other,
    syrianIp: false,
};

const ClientHintsContext = createContext<ClientHints>(DEFAULT_CLIENT_HINTS);

/** Reads the `client` prop of an Inertia page, falling back to the defaults. */
export function clientHintsFrom(props: Record<string, unknown> | undefined): ClientHints {
    const client = props?.client;
    if (!client || typeof client !== 'object') return DEFAULT_CLIENT_HINTS;
    return { ...DEFAULT_CLIENT_HINTS, ...(client as Partial<ClientHints>) };
}

export function ClientHintsProvider({ value, children }: { value: ClientHints; children: ReactNode }) {
    return <ClientHintsContext.Provider value={value}>{children}</ClientHintsContext.Provider>;
}

export function useClientHints(): ClientHints {
    return useContext(ClientHintsContext);
}
