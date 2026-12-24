import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { usePage } from '@inertiajs/react';
import { useConsentBannerPending } from '@/Lib/analyticsConsent';
import {
    dueInstallGuide,
    installMoment,
    isNotifyCardDue,
    isReturningVisitor,
    isVisitorBusy,
    useInstallOffer,
    useNotifyCardDue,
    type InstallGuide,
    type InstallTrigger,
} from '@/Lib/installApp';
import ErrorBoundary from './ErrorBoundary';

const InstallCard = React.lazy(() => import('./InstallCard'));
const NotifyCard = React.lazy(() => import('./NotifyCard'));

type OpenCard =
    | { kind: 'install'; guide: InstallGuide; trigger: InstallTrigger; path: string }
    | { kind: 'notify' };

const BUSY_RETRY_MS = 5_000;

/**
 * Opens the install card in the browser, or the notifications card on the home
 * screen, once the consent card is answered. It waits for a sign that the site
 * was already useful, because a card on a first visit's first seconds is noise.
 */
export default function AppCards({ path, allowed }: { path: string; allowed: boolean }) {
    const { pushEnabled } = usePage<{ pushEnabled?: boolean }>().props;
    const consentBannerPending = useConsentBannerPending();
    const installDue = useInstallOffer('due') !== null;
    const notifyDue = useNotifyCardDue() && pushEnabled === true;
    const pageViews = useRef(0);
    const [card, setCard] = useState<OpenCard | null>(null);
    const close = useCallback(() => setCard(null), []);

    useEffect(() => {
        pageViews.current += 1;
    }, [path]);

    useEffect(() => {
        // Closed and not only hidden: the visitor can follow the card's advice on
        // such a page (/notifications), and it must not come back after that.
        if (!allowed) setCard(null);
        if (!allowed || consentBannerPending) return;

        let timer: ReturnType<typeof setTimeout> | undefined;
        // `next` is asked when the wait ends: an install can finish during it.
        const openIn = (wait: number, next: () => OpenCard | null) => {
            clearTimeout(timer);
            timer = setTimeout(() => {
                if (isVisitorBusy()) openIn(BUSY_RETRY_MS, next);
                else setCard((open) => open ?? next());
            }, wait);
        };

        if (pushEnabled && isNotifyCardDue()) {
            openIn(3_000, () => (isNotifyCardDue() ? { kind: 'notify' } : null));
            return () => clearTimeout(timer);
        }
        if (dueInstallGuide() === null) return;

        const offer = (trigger: InstallTrigger) => (): OpenCard | null => {
            const guide = dueInstallGuide();
            return guide && { kind: 'install', guide, trigger, path };
        };
        const { trigger, wait } = installMoment(isReturningVisitor(), pageViews.current);
        openIn(wait, offer(trigger));

        // Back from an app store, a call or another site the page sent them to.
        let left = false;
        const onVisibilityChange = () => {
            if (document.hidden) left = true;
            else if (left) openIn(2_000, offer('came_back'));
        };
        document.addEventListener('visibilitychange', onVisibilityChange);
        return () => {
            clearTimeout(timer);
            document.removeEventListener('visibilitychange', onVisibilityChange);
        };
    }, [path, allowed, consentBannerPending, pushEnabled]);

    // Here and not in the card, because an install can also finish while the card loads.
    useEffect(() => {
        window.addEventListener('appinstalled', close);
        return () => window.removeEventListener('appinstalled', close);
    }, [close]);

    // The visitor can also answer inside a page or in another tab while the card is open.
    if (card === null || !allowed || !(card.kind === 'install' ? installDue : notifyDue)) return null;

    // A card that cannot load, on a lost connection, must not take the page with it.
    return (
        <ErrorBoundary fallback={null}>
            <Suspense fallback={null}>
                {card.kind === 'install' ? (
                    <InstallCard guide={card.guide} trigger={card.trigger} path={card.path} onClose={close} />
                ) : (
                    <NotifyCard onClose={close} />
                )}
            </Suspense>
        </ErrorBoundary>
    );
}
