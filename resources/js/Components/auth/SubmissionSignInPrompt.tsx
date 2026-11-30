import { Button } from '@/Components/ui/button';
import { googleLoginHref } from '@/Lib/authRedirect';
import { cn } from '@/Lib/utils';

export interface SubmissionSignInPromptProps {
    message?: string;
    redirectPath?: string | null;
    onCancel?: () => void;
    cancelLabel?: string;
    className?: string;
}

const DEFAULT_MESSAGE =
    'يتطلب إرسال المساهمات والاقتراحات تسجيل الدخول بحسابك لضمان موثوقيتها ومراجعتها.';
const DEFAULT_CANCEL_LABEL = 'إلغاء';

function GoogleMark() {
    return (
        <svg aria-hidden="true" className="h-4 w-4 shrink-0" viewBox="0 0 24 24">
            <path
                fill="currentColor"
                d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
                fill="currentColor"
                d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
                fill="currentColor"
                d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
            />
            <path
                fill="currentColor"
                d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
            />
        </svg>
    );
}

/**
 * Shared sign-in prompt shown to unauthenticated visitors before submitting content.
 */
export function SubmissionSignInPrompt({
    message = DEFAULT_MESSAGE,
    redirectPath,
    onCancel,
    cancelLabel = DEFAULT_CANCEL_LABEL,
    className,
}: SubmissionSignInPromptProps) {
    return (
        <div
            dir="rtl"
            className={cn(
                'space-y-4 rounded-xl border border-border bg-muted/30 p-5 text-center',
                className,
            )}
        >
            <p className="text-sm leading-relaxed text-foreground">{message}</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
                <Button asChild variant="outline" className="gap-2 bg-background px-4">
                    <a href={googleLoginHref(redirectPath)} className="flex items-center gap-2">
                        <GoogleMark />
                        <span>تسجيل الدخول</span>
                    </a>
                </Button>
                {onCancel ? (
                    <Button type="button" variant="ghost" onClick={onCancel}>
                        {cancelLabel}
                    </Button>
                ) : null}
            </div>
        </div>
    );
}

export default SubmissionSignInPrompt;
