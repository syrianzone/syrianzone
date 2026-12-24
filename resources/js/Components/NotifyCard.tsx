import { Link } from '@inertiajs/react';
import { BellRing } from 'lucide-react';
import { Button } from '@/Components/ui/button';
import {
    finishCard,
    isFirstOpen,
    NOTIFY_CARD,
    rememberFirstOpen,
    snoozeCard,
    type InstallGuide,
} from '@/Lib/installApp';
import { CornerCard, useImpression } from './InstallCard';

/** Invites a visitor who opened the site from the home screen to pick notifications. */
export default function NotifyCard({
    device,
    onClose,
}: {
    device: InstallGuide | 'desktop';
    onClose: () => void;
}) {
    // iOS reports no install, so the first launch from the home screen is the only sign of one.
    useImpression(isFirstOpen() ? { action: 'first_open', guide: device } : null, rememberFirstOpen);

    return (
        <CornerCard label="اختيار الإشعارات">
            <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <BellRing aria-hidden="true" className="size-6" />
                </span>
                <div>
                    <p className="text-base font-bold leading-snug">بقيت خطوة: اختر ما يصلك</p>
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                        تنبيه عند كل صلاة في محافظتك، وملخص يومي بالوظائف والوعود والتعيينات الجديدة. بلا حساب،
                        وتوقفها متى شئت.
                    </p>
                </div>
            </div>
            <div className="mt-4 flex items-center gap-2">
                <Button asChild className="flex-1">
                    <Link
                        href="/notifications"
                        onClick={() => {
                            finishCard(NOTIFY_CARD);
                            onClose();
                        }}
                    >
                        اختيار الإشعارات
                    </Link>
                </Button>
                <Button
                    type="button"
                    variant="outline"
                    className="flex-1"
                    onClick={() => {
                        snoozeCard(NOTIFY_CARD);
                        onClose();
                    }}
                >
                    ليس الآن
                </Button>
            </div>
        </CornerCard>
    );
}
