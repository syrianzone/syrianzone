import { cn } from '@/Lib/utils';

/** The words the calligraphy spells. */
const CALLIGRAPHY = 'الشهيد بإذن الله';

/**
 * «الشهيد بإذن الله» in calligraphy, in the colour of the text around it. Any
 * other wording, such as «الشهيدة», stands in the same space as text.
 */
export function Honorific({ title, className }: { title: string; className?: string }) {
    if (title === CALLIGRAPHY) {
        return <span role="img" aria-label={title} className={cn('honorific-mark mx-auto block', className)} />;
    }

    return (
        <span className={cn('honorific-text mx-auto grid place-items-center whitespace-nowrap text-center', className)}>
            <span className="quran-rasm-uthmani leading-none">{title}</span>
        </span>
    );
}
