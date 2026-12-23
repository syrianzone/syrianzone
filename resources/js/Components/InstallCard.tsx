import { useEffect, type ReactNode } from 'react';
import { Ellipsis, EllipsisVertical, Share, SquarePlus } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { subscribeAnalyticsLoad, trackEvent } from '@/Lib/analyticsConsent';
import {
    finishInstallCard,
    promptInstall,
    snoozeInstallCard,
    useCanPromptInstall,
    type InstallGuide,
} from '@/Lib/installApp';

/** A menu label as the phone shows it, in Arabic and in English. */
function Label({ ar, en }: { ar: string; en: string }) {
    return (
        <>
            <strong className="font-semibold text-foreground">«{ar}»</strong>{' '}
            <bdi dir="ltr" lang="en" className="whitespace-nowrap">({en})</bdi>
        </>
    );
}

const ICON = 'inline size-4 align-text-bottom text-primary';

// The labels are the ones in Apple's and Google's Arabic help pages. Safari on
// iOS 26 keeps the share button inside the page menu in its default layout.
const STEPS: Record<InstallGuide, ReactNode[]> = {
    ios: [
        <>
            اضغط <Share aria-hidden="true" className={ICON} /> <Label ar="مشاركة" en="Share" />. إن لم تجدها، فافتح
            قائمة الصفحة <Ellipsis aria-hidden="true" className={ICON} /> أولاً.
        </>,
        <>
            مرّر للأسفل واختر <SquarePlus aria-hidden="true" className={ICON} />{' '}
            <Label ar="إضافة إلى الشاشة الرئيسية" en="Add to Home Screen" />.
        </>,
        <>
            اضغط <Label ar="إضافة" en="Add" />.
        </>,
    ],
    android: [
        <>
            افتح قائمة المتصفح <EllipsisVertical aria-hidden="true" className={ICON} /> بجانب شريط العناوين.
        </>,
        <>
            اختر <Label ar="تثبيت وإنشاء اختصار" en="Install" /> أو{' '}
            <Label ar="إضافة إلى الشاشة الرئيسية" en="Add to Home screen" />.
        </>,
        <>
            أكّد بالضغط على <Label ar="تثبيت" en="Install" />.
        </>,
    ],
    'in-app': [
        <>
            أنت الآن داخل متصفح تطبيق آخر. افتح قائمته{' '}
            <Ellipsis aria-hidden="true" className={ICON} /> أولاً.
        </>,
        <>
            اختر <Label ar="فتح في المتصفح" en="Open in browser" />.
        </>,
        <>اتبع خطوات الإضافة التي ستظهر لك هناك.</>,
    ],
};

/** The numbered steps alone, for any page that needs the site installed first. */
export function InstallSteps({ guide }: { guide: InstallGuide }) {
    return (
        <ol className="list-decimal space-y-1.5 ps-5 text-sm leading-relaxed text-muted-foreground">
            {STEPS[guide].map((step, index) => (
                <li key={index}>{step}</li>
            ))}
        </ol>
    );
}

/**
 * Offers to put the site on the phone's home screen. Like the consent card, it
 * does not take focus or block the page.
 */
export default function InstallCard({ guide, onClose }: { guide: InstallGuide; onClose: () => void }) {
    const canPrompt = useCanPromptInstall();

    useEffect(() => {
        const payload = {
            action: 'card_shown',
            guide,
            can_prompt: canPrompt,
        } as const;
        if (trackEvent('pwa_install_action', payload)) return;
        const unsubscribe = subscribeAnalyticsLoad(() => {
            if (trackEvent('pwa_install_action', payload)) {
                unsubscribe();
            }
        });
        return unsubscribe;
        // Track the initial impression once; if gtag finishes loading while the card
        // is still visible, send it then and discard if the card closes first.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const close = (installed: boolean) => {
        if (installed) finishInstallCard();
        else snoozeInstallCard();
        onClose();
    };

    const handlePromptClick = async () => {
        trackEvent('pwa_install_action', {
            action: 'prompt_clicked',
            guide,
            can_prompt: true,
        });
        close(await promptInstall());
    };

    const handleManualConfirm = () => {
        trackEvent('pwa_install_action', {
            action: 'manual_confirmed',
            guide,
            can_prompt: false,
        });
        close(true);
    };

    const handleSnooze = () => {
        trackEvent('pwa_install_action', {
            action: 'snoozed',
            guide,
            can_prompt: canPrompt,
        });
        close(false);
    };

    return (
        <section
            aria-label="إضافة الموقع إلى الشاشة الرئيسية"
            className="fixed z-20 start-3 end-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom)+var(--sz-mini-player-inset,0px))] max-h-[calc(100dvh-1.5rem-env(safe-area-inset-bottom)-var(--sz-mini-player-inset,0px))] overflow-y-auto rounded-xl border border-border bg-card p-4 text-card-foreground shadow-lg md:start-4 md:end-auto md:w-96"
        >
            <div className="flex items-center gap-3">
                <img src="/assets/icon-192-v2.png" alt="" width={44} height={44} className="size-11 shrink-0" />
                <div>
                    <p className="text-sm font-bold">أضف المساحة السورية إلى شاشتك الرئيسية</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                        تُفتح كتطبيق، وتبقى الصفحات التي زرتها متاحة بلا إنترنت.
                    </p>
                </div>
            </div>

            {!canPrompt && (
                <div className="mt-3">
                    <InstallSteps guide={guide} />
                </div>
            )}

            <div className="mt-4 flex items-center gap-2">
                {canPrompt ? (
                    <Button type="button" className="flex-1" onClick={handlePromptClick}>
                        تثبيت
                    </Button>
                ) : (
                    guide !== 'in-app' && (
                        <Button type="button" variant="secondary" className="flex-1" onClick={handleManualConfirm}>
                            أضفتها
                        </Button>
                    )
                )}
                <Button type="button" variant="outline" className="flex-1" onClick={handleSnooze}>
                    ليس الآن
                </Button>
            </div>
        </section>
    );
}
