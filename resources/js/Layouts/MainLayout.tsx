import React, { createContext, Suspense, useContext, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from '@/Contexts/AuthContext';
import ConditionalLayout from '@/Components/ConditionalLayout';
import RouteAnnouncer from '@/Components/RouteAnnouncer';
import AnalyticsConsentBanner from '@/Components/AnalyticsConsentBanner';
import SeoHead from '@/Components/SeoHead';
import { useUsageTracker } from '@/Domain/quran/usageStore';
import { focusInlineSearch, useAppShell } from '@/Lib/appShell';
import { onConfirmRequested } from '@/Lib/confirm';
import { onToastRequested } from '@/Lib/notify';

const loadCommandPalette = () => import('@/Components/GlobalCommandPalette');
const GlobalCommandPalette = React.lazy(loadCommandPalette);
const ConfirmHost = React.lazy(() => import('@/Components/ConfirmHost'));
const ToasterHost = React.lazy(() => import('@/Components/ToasterHost'));
const SettingsSync = React.lazy(() => import('@/Domain/settings/SettingsSyncView'));

/** Warm the command palette chunk on hover/focus of a search trigger. */
export function prefetchCommandPalette(): void {
    void loadCommandPalette();
}

/** Mounts ToasterHost only once notify.* is actually invoked. */
function DeferredToasterHost() {
    const [needed, setNeeded] = useState(false);

    useEffect(() => {
        if (needed) return;
        return onToastRequested(() => setNeeded(true));
    }, [needed]);

    if (!needed) return null;

    return (
        <Suspense fallback={null}>
            <ToasterHost />
        </Suspense>
    );
}

/** Mounts ConfirmHost only once confirmDialog() is actually invoked. */
function DeferredConfirmHost() {
    const [needed, setNeeded] = useState(false);

    useEffect(() => {
        if (needed) return;
        return onConfirmRequested(() => setNeeded(true));
    }, [needed]);

    if (!needed) return null;

    return (
        <Suspense fallback={null}>
            <ConfirmHost />
        </Suspense>
    );
}

/** Mounts SettingsSync only for signed-in visitors. */
function AuthOnlySettingsSync() {
    const { user } = useAuth();
    if (!user?.id) return null;

    return (
        <Suspense fallback={null}>
            <SettingsSync />
        </Suspense>
    );
}

/**
 * The palette is a large search UI that only does work once opened, so it is
 * loaded strictly on demand (open trigger, Ctrl/Cmd+K, or hover prefetch).
 *
 * Nothing is rendered on the server or on the first client render, so SSR and
 * hydration stay identical.
 */
function DeferredCommandPalette() {
    const [mounted, setMounted] = useState(false);
    const open = useAppShell((s) => s.searchOpen);
    const setSearchOpen = useAppShell((s) => s.setSearchOpen);

    // Mounted on demand: the navbar trigger or the shortcut sets `searchOpen`.
    useEffect(() => {
        if (open) setMounted(true);
    }, [open]);

    // The one Ctrl/Cmd+K handler for the app. A page that renders an inline
    // search field (the homepage) registers its focus function in the store, so
    // the shortcut focuses that field instead of opening the palette; with no
    // registered field it toggles the palette. Living here, above the lazy
    // chunk, means the first keypress is never lost.
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'k') return;
            e.preventDefault();
            if (focusInlineSearch()) return;
            if (!mounted) {
                // Keep the open request so the palette opens once it arrives.
                setSearchOpen(true);
                setMounted(true);
                return;
            }
            setSearchOpen(!useAppShell.getState().searchOpen);
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [mounted, setSearchOpen]);

    if (!mounted) return null;

    return (
        <Suspense fallback={null}>
            <GlobalCommandPalette />
        </Suspense>
    );
}

const MainLayoutMountedContext = createContext(false);

function MainLayoutShell({ children }: { children: React.ReactNode }) {
    // Starts the global listening-usage tracker, once per app.
    useUsageTracker();

    return (
        <MainLayoutMountedContext.Provider value={true}>
            <AuthProvider>
                <SeoHead />
                <ConditionalLayout>
                    {children}
                </ConditionalLayout>
                <AuthOnlySettingsSync />
                <DeferredCommandPalette />
                {/* One feedback language for the whole app: toasts + confirmations. */}
                <DeferredToasterHost />
                <DeferredConfirmHost />
                {/* Mounted once here so every layout (incl. the full-screen transit
                    map and studio) gets the analytics consent card exactly once. */}
                <AnalyticsConsentBanner />
                <RouteAnnouncer />
            </AuthProvider>
        </MainLayoutMountedContext.Provider>
    );
}

/**
 * Default persistent Inertia layout callback (shared by app.tsx and ssr.tsx so
 * browser hydration and SSR render the exact same tree).
 */
export function withMainLayout(page: React.ReactNode): React.ReactNode {
    return <MainLayoutShell>{page}</MainLayoutShell>;
}

/**
 * Application shell. When mounted as a persistent Inertia layout via
 * `withMainLayout`, nested `<MainLayout>` wrappers inside pages, `AdminLayout`,
 * or `TransitLayout` become transparent pass-throughs so the navbar, footer,
 * auth context, and toasts survive Inertia visits without remounting.
 */
export default function MainLayout({ children }: { children: React.ReactNode }) {
    const alreadyMounted = useContext(MainLayoutMountedContext);
    if (alreadyMounted) {
        return <>{children}</>;
    }

    return <MainLayoutShell>{children}</MainLayoutShell>;
}
