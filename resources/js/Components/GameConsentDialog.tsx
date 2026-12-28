import { useState } from 'react';
import { Link } from '@inertiajs/react';
import {
    AlertDialog,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogHeader,
    AlertDialogTitle,
} from '@/Components/ui/alert-dialog';
import { CONSENT_TEXT, ConsentAnswers } from './AnalyticsConsentBanner';

/**
 * The statistics question in a game: in the middle of the screen, before the
 * first move, because a card at the edge would lie on the hand or the start
 * button. No answer is chosen in advance. Escape records nothing and puts the
 * question off until the visitor leaves the games, so it never opens over a match.
 */
export default function GameConsentDialog() {
    const [open, setOpen] = useState(true);

    return (
        <AlertDialog open={open} onOpenChange={setOpen}>
            <AlertDialogContent
                dir="rtl"
                className="max-w-xs rounded-2xl p-5 focus:outline-none"
                onOpenAutoFocus={(event) => {
                    event.preventDefault();
                    (event.currentTarget as HTMLElement).focus();
                }}
                onCloseAutoFocus={(event) => {
                    event.preventDefault();
                    document.getElementById('main-content')?.focus({ preventScroll: true });
                }}
            >
                <AlertDialogHeader>
                    <AlertDialogTitle>إحصاءات الزيارات</AlertDialogTitle>
                    <AlertDialogDescription className="leading-relaxed">{CONSENT_TEXT}</AlertDialogDescription>
                </AlertDialogHeader>
                <div className="flex gap-2">
                    <ConsentAnswers />
                </div>
                <Link
                    href="/privacy"
                    className="justify-self-center text-xs text-primary underline underline-offset-2 hover:no-underline"
                >
                    سياسة الخصوصية
                </Link>
            </AlertDialogContent>
        </AlertDialog>
    );
}
