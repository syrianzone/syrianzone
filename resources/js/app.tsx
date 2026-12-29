import '../css/app.css';

import { type ComponentType } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { createInertiaApp, router } from '@inertiajs/react';
import { pageResolver } from '@/Lib/pages';
import { watchSystemTheme } from '@/Lib/theme';
import { watchFontStorage } from '@/Lib/font';
import { watchInstallPrompt } from '@/Lib/installApp';
import { watchFailedVisits } from '@/Lib/failedVisit';
import { loadAnalytics, trackPageView } from '@/Lib/analyticsConsent';
import { AppRoot } from '@/Providers/AppRoot';
import { clientHintsFrom } from '@/Lib/clientHints';
import MainLayout from '@/Layouts/MainLayout';

// errors + sampled tracing. no-op locally: the dsn is only injected in ci builds.
// rate comes from the VITE_SENTRY_TRACES_SAMPLE_RATE repo variable (baked at build).
// same-origin requests get trace headers by default, which is all inertia needs.
if (import.meta.env.VITE_SENTRY_DSN) {
    import('@sentry/react').then((Sentry) => {
        const privateAmanRequest = /\/api\/v1\/(?:aman\/links|admin\/aman-links)(?:[/\s?#]|$)/;
        Sentry.init({
            dsn: import.meta.env.VITE_SENTRY_DSN,
            release: import.meta.env.VITE_SENTRY_RELEASE,
            sendDefaultPii: false,
            beforeBreadcrumb(breadcrumb) {
                const url = typeof breadcrumb.data?.url === 'string' ? breadcrumb.data.url : '';
                return privateAmanRequest.test(url) || privateAmanRequest.test(breadcrumb.message ?? '') ? null : breadcrumb;
            },
            integrations: [
                Sentry.browserTracingIntegration({
                    shouldCreateSpanForRequest: (url) => !privateAmanRequest.test(url),
                }),
            ],
            tracesSampleRate: Number(import.meta.env.VITE_SENTRY_TRACES_SAMPLE_RATE) || 0,
        });
    });
}

// keep data-theme in sync with the device scheme while the preference is
// 'system', and theme/font with choices made in other tabs
watchSystemTheme();
watchFontStorage();
watchInstallPrompt();
watchFailedVisits();

// Only a visitor who allowed notifications can have a subscription to repair.
if ('Notification' in window && Notification.permission === 'granted') {
    void import('@/Domain/push/push').then((push) => push.repairPushSubscription()).catch(() => undefined);
}

// If a visitor's tab or cached HTML references a Vite chunk hash from an older
// deploy, reload once so the browser picks up the new manifest cleanly instead
// of failing with an uncaught dynamic-import 404.
window.addEventListener('vite:preloadError', (event) => {
    const key = 'sz_chunk_reload_at';
    const last = Number(sessionStorage.getItem(key) || '0');
    if (Date.now() - last < 15_000) return;
    event.preventDefault();
    sessionStorage.setItem(key, String(Date.now()));
    window.location.reload();
});

const appName = import.meta.env.VITE_APP_NAME || 'Syrian Zone';

// React reports a Suspense boundary the server could not finish (error #419)
// as a recoverable error, then renders that part in the browser. That is the
// expected path for the lazily loaded maps and board widgets: they never
// resolve during the server's renderToString. Every other recoverable error,
// a real hydration mismatch included, is still reported the way React does by
// default.
function reportRecoverableError(error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    if (/#419\b|could not finish this Suspense boundary/.test(message)) return;
    if (typeof window.reportError === 'function') window.reportError(error);
    else console.error(error);
}

// Page modules only. Folders starting with `_` (`_components`, `_lib`, …) hold
// a page's private parts, never an Inertia page: listing them here would put
// ~130 more lazy entries (with their preload lists) in this entry chunk and
// force each into its own chunk. Keep in sync with ssr.tsx.
const pages = import.meta.glob<{ default: ComponentType }>(['./Pages/**/*.tsx', '!./Pages/**/_*/**']);
const documentPolicyHeaders: Record<string, string> = {
    'Muslim/Qibla/Index': 'X-Qibla-Document',
    'Aman/Qr': 'X-Aman-Qr-Document',
};
let documentPolicyHeader: string | undefined;

createInertiaApp({
    // SeoHead supplies the full title (already carrying the brand), so the
    // callback is identity rather than appending the app name again.
    title: (title) => title || appName,
    resolve: pageResolver(pages),
    layout: () => MainLayout,
    defaults: {
        visitOptions: (_href, options) => documentPolicyHeader
            ? { headers: { ...options.headers, [documentPolicyHeader]: '1' } }
            : {},
    },
    setup({ el, App, props }) {
        documentPolicyHeader = documentPolicyHeaders[props.initialPage.component];
        const tree = (
            <AppRoot hints={clientHintsFrom(props.initialPage.props)}>
                <App {...props} />
            </AppRoot>
        );
        // Hydrate the server-rendered markup instead of discarding it. When the
        // SSR server was unavailable the container is empty (Inertia falls back
        // to client rendering), and there is nothing to hydrate.
        if (el.hasChildNodes()) {
            hydrateRoot(el, tree, { onRecoverableError: reportRecoverableError });
        } else {
            createRoot(el).render(tree);
        }
    },
    progress: {
        // the active theme's primary, not a fixed blue that no theme uses
        color: 'hsl(var(--primary))',
    },
});

// Analytics. Lib/analyticsConsent.ts owns the decision and the loading:
// loadAnalytics() is a no-op unless the visitor already agreed, and the
// Inertia handler below sends nothing until then (the initial page view is
// queued by the module when it loads gtag.js).
loadAnalytics();

// Inertia fires `navigate` on the initial visit as well; bootstrap() in
// Lib/analyticsConsent.ts already queues the initial page view when gtag loads,
// so skip the first navigate event to prevent double-counting on cached loads.
let initialNavigatePending = true;
router.on('navigate', (event) => {
    if (initialNavigatePending) {
        initialNavigatePending = false;
        return;
    }
    trackPageView(event.detail.page.url);
});
