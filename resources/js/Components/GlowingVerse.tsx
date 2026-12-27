import { cn } from '@/Lib/utils';
import './GlowingVerse.css';

interface Props {
    /** The verse in the Uthmani script, without its brackets. */
    verse: string;
    /** Its sura and number. */
    source: string;
    className?: string;
    /** The size of the verse. */
    verseClassName?: string;
    sourceClassName?: string;
}

/** A verse of the Quran in the mushaf's script, glowing softly, with its place under it. */
export function GlowingVerse({ verse, source, className, verseClassName, sourceClassName }: Props) {
    return (
        <figure className={cn('mx-auto text-center', className)}>
            <blockquote data-verse={`﴿${verse}﴾`} className={cn('glowing-verse quran-rasm-uthmani isolate', verseClassName)}>
                <span aria-hidden="true">﴿</span>
                {verse}
                <span aria-hidden="true">﴾</span>
            </blockquote>
            <figcaption className={cn('mt-2 text-sm text-muted-foreground', sourceClassName)}>{source}</figcaption>
        </figure>
    );
}
