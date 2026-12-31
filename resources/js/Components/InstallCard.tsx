import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Bell, Ellipsis, EllipsisVertical, Share, Smartphone, SquarePlus, WifiOff } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import { subscribeAnalyticsLoad, trackEvent, type AnalyticsEventMap } from '@/Lib/analyticsConsent';
import type { GameApp } from '@/Lib/gameApps';
import {
    finishCard,
    gameAppCard,
    INSTALL_CARD,
    promptInstall,
    snoozeCard,
    useCanPromptInstall,
    type InstallGuide,
    type InstallTrigger,
} from '@/Lib/installApp';
import { routeFamily } from '@/Lib/routes';
import { cn } from '@/Lib/utils';

type InstallEvent = AnalyticsEventMap['pwa_install_action'];
export type InstallSurface = NonNullable<InstallEvent['surface']>;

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

/** A card that opens by itself. Like the consent card, it does not take focus or block the page. */
export function CornerCard({ label, children }: { label: string; children: ReactNode }) {
    return (
        <section
            aria-label={label}
            className="fixed z-20 start-3 end-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom)+var(--sz-mini-player-inset,0px))] max-h-[calc(100dvh-1.5rem-env(safe-area-inset-bottom)-var(--sz-mini-player-inset,0px))] overflow-y-auto rounded-xl border border-border bg-card p-4 text-card-foreground shadow-lg motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 md:start-4 md:end-auto md:w-96"
        >
            {children}
        </section>
    );
}

/** Sends one event when a card first shows. If analytics is still loading, sends it once that finishes. */
function useImpression(payload: InstallEvent): void {
    useEffect(() => {
        if (trackEvent('pwa_install_action', payload)) return;
        const unsubscribe = subscribeAnalyticsLoad(() => {
            if (trackEvent('pwa_install_action', payload)) unsubscribe();
        });
        return unsubscribe;
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
}

/** What the install buttons do, the same in the card, inside a page and, for the app of a `game`, in the game. */
export function useInstall(guide: InstallGuide, surface: InstallSurface, game?: GameApp) {
    const card = game ? gameAppCard(game) : INSTALL_CARD;
    const canPrompt = useCanPromptInstall();
    const [stepsOpen, setStepsOpen] = useState(false);
    const stepsOpenedAt = useRef(0);
    const track = (action: InstallEvent['action']) =>
        trackEvent('pwa_install_action', { action, guide, surface, game: game?.slug, can_prompt: canPrompt });

    return {
        canPrompt,
        // The browser's own dialog can become ready while the steps are open.
        stepsOpen: stepsOpen && !canPrompt,
        /** Opens the browser's dialog, or the written steps. Resolves with what the visitor chose in the dialog. */
        start: async (): Promise<'accepted' | 'dismissed' | 'steps'> => {
            if (!canPrompt) {
                track('steps_opened');
                setStepsOpen(true);
                stepsOpenedAt.current = Date.now();
                return 'steps';
            }
            track('prompt_clicked');
            if (!(await promptInstall(surface))) return 'dismissed';
            finishCard(card);
            return 'accepted';
        },
        /** False for the second tap of a double tap: «أضفتها» takes the place of the first button. */
        confirm: (): boolean => {
            if (Date.now() - stepsOpenedAt.current < 700) return false;
            track('manual_confirmed');
            finishCard(card);
            return true;
        },
        snooze: () => {
            track('snoozed');
            snoozeCard(card);
        },
    };
}

const THEN_CHOOSE = 'أضف الموقع إلى شاشتك الرئيسية، ثم اختر إشعاراتك.';

/** The first words of the card, about the section the visitor is in. */
const PITCHES: Record<string, { title: string; text: string }> = {
    govapps: { title: 'دليل التطبيقات الحكومية بلمسة واحدة', text: 'أضف الدليل إلى شاشتك الرئيسية، وعُد إليه متى احتجت.' },
    muslim: { title: 'تنبيه عند كل صلاة في محافظتك', text: THEN_CHOOSE },
    jobs: { title: 'الوظائف الجديدة تصلك كل يوم', text: THEN_CHOOSE },
    promises: { title: 'جديد الوعود يصلك كل يوم', text: THEN_CHOOSE },
    govtcvs: { title: 'التعيينات الحكومية الجديدة تصلك', text: THEN_CHOOSE },
};
const PITCH = { title: 'المساحة السورية على شاشتك', text: 'أضف الموقع إلى شاشتك الرئيسية، مجاناً وبلا حساب.' };

const BENEFITS = [
    { icon: Bell, text: 'إشعارات تختارها: الصلاة والوظائف والوعود والتعيينات' },
    { icon: WifiOff, text: 'الصفحات التي زرتها تُفتح بلا إنترنت' },
    { icon: Smartphone, text: 'يُفتح بملء الشاشة، ولا يكاد يشغل مساحة' },
];

/** Offers to put the site on the phone's home screen: first why, then how. */
export default function InstallCard({
    guide,
    trigger,
    path,
    onClose,
}: {
    guide: InstallGuide;
    trigger: InstallTrigger;
    /** The page the card opened on. */
    path: string;
    onClose: () => void;
}) {
    const install = useInstall(guide, 'card');
    const pitch = PITCHES[routeFamily(path) ?? ''] ?? PITCH;
    useImpression({ action: 'card_shown', guide, surface: 'card', trigger, can_prompt: install.canPrompt });

    const start = async () => {
        const result = await install.start();
        if (result === 'steps') return;
        if (result === 'dismissed') snoozeCard(INSTALL_CARD);
        onClose();
    };

    return (
        <CornerCard label="إضافة الموقع إلى الشاشة الرئيسية">
            <div className="flex items-center gap-3">
                <img src="/assets/icon-192-v2.png" alt="" width={44} height={44} className="size-11 shrink-0" />
                <div>
                    <p className="text-base font-bold leading-snug">{pitch.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{pitch.text}</p>
                </div>
            </div>

            <div className="mt-3">
                {install.stepsOpen ? (
                    <InstallSteps guide={guide} />
                ) : (
                    <ul className="space-y-2 text-sm">
                        {BENEFITS.map(({ icon: Icon, text }) => (
                            <li key={text} className="flex items-center gap-2.5">
                                <Icon aria-hidden="true" className="size-4 shrink-0 text-primary" />
                                {text}
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className="mt-4 flex items-center gap-2">
                {install.stepsOpen ? (
                    guide !== 'in-app' && (
                        <Button
                            type="button"
                            variant="secondary"
                            className="flex-1"
                            onClick={() => {
                                if (install.confirm()) onClose();
                            }}
                        >
                            أضفتها
                        </Button>
                    )
                ) : (
                    <Button type="button" className="flex-1" onClick={() => void start()}>
                        {install.canPrompt ? 'تثبيت' : 'أضفها إلى شاشتي'}
                    </Button>
                )}
                <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    onClick={() => {
                        install.snooze();
                        onClose();
                    }}
                >
                    ليس الآن
                </Button>
            </div>
        </CornerCard>
    );
}

/** The places where the site itself is offered, besides the card. */
export type BandSurface = Exclude<InstallSurface, 'card' | 'game_end' | 'game_menu'>;

const PLACES: Record<BandSurface, { title: string; text: string }> = {
    home: { title: 'ضع المساحة السورية على شاشتك', text: 'إشعارات الصلاة والوظائف، وصفحاتك بلا إنترنت.' },
    govapps: { title: 'أبقِ هذا الدليل على شاشتك', text: 'تصل إلى التطبيقات الحكومية بلمسة واحدة متى احتجت.' },
    menu: { title: 'أضف الموقع إلى شاشتك', text: 'إشعارات الصلاة والوظائف، وصفحاتك بلا إنترنت.' },
};

/** The offer inside a page or the menu. Rendered by `InstallBand`, which decides whether it applies. */
export function InstallBandContent({
    guide,
    surface,
    className,
}: {
    guide: InstallGuide;
    surface: BandSurface;
    className?: string;
}) {
    const install = useInstall(guide, surface);
    const place = PLACES[surface];

    return (
        <div className={cn('rounded-xl border border-primary/30 bg-card p-3', className)}>
            <div className="flex items-center gap-3">
                <img src="/assets/icon-192-v2.png" alt="" width={40} height={40} className="size-10 shrink-0" />
                <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold leading-snug text-foreground">{place.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{place.text}</p>
                </div>
                {!install.stepsOpen && (
                    <Button type="button" size="sm" className="shrink-0" onClick={() => void install.start()}>
                        {install.canPrompt ? 'تثبيت' : 'إضافة'}
                    </Button>
                )}
            </div>
            {install.stepsOpen && (
                <div data-install-steps="" className="mt-3 space-y-3">
                    <InstallSteps guide={guide} />
                    {guide !== 'in-app' && (
                        <Button type="button" size="sm" variant="secondary" onClick={install.confirm}>
                            أضفتها
                        </Button>
                    )}
                </div>
            )}
        </div>
    );
}
