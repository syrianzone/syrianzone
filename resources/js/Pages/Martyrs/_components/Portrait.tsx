import { portraitUrl } from '@/Domain/martyrs/martyrs';
import { cn } from '@/Lib/utils';

const HONORIFIC = /^(الأب|د\.|المقدم|العقيد|الرائد|النقيب|الملازم|أول)$/;

/** The given name, without a rank or title; «عبد …» and «أبو …» are kept whole. */
export function givenName(name: string): string {
    const words = name.split(' ').filter((word) => !HONORIFIC.test(word));
    return /^(عبد|أبو)$/.test(words[0]) ? words.slice(0, 2).join(' ') : words[0];
}

/**
 * A cut-out portrait. Every file has the same frame, head size, eye line and
 * tone, so the faces line up from one panel to the next. Where no clear photo is
 * known the given name stands in an eight-pointed star.
 */
export function Portrait({
    name,
    portrait,
    family = false,
    className,
}: {
    name: string;
    portrait: string | null;
    /** A wide photo of several people, shown whole in the space of one portrait. */
    family?: boolean;
    className?: string;
}) {
    if (portrait && family) {
        return (
            <div className={cn('grid aspect-[8/9] content-center justify-center', className)}>
                <img
                    src={portraitUrl(portrait)}
                    alt={`صورة ${name}`}
                    width={679}
                    height={452}
                    loading="lazy"
                    decoding="async"
                    draggable={false}
                    className="martyr-family-photo select-none"
                />
            </div>
        );
    }

    if (portrait) {
        return (
            <img
                src={portraitUrl(portrait)}
                alt={`صورة ${name}`}
                width={480}
                height={540}
                loading="lazy"
                decoding="async"
                draggable={false}
                className={cn('aspect-[8/9] select-none object-contain', className)}
            />
        );
    }

    return (
        <div aria-hidden="true" className={cn('relative grid aspect-[8/9] place-items-center', className)}>
            <svg viewBox="0 0 100 100" className="absolute w-[82%] fill-none stroke-input" strokeWidth="0.8">
                <rect x="20" y="20" width="60" height="60" />
                <rect x="20" y="20" width="60" height="60" transform="rotate(45 50 50)" />
                <circle cx="50" cy="50" r="30" />
            </svg>
            <span className="relative font-display text-2xl font-bold text-muted-foreground">{givenName(name)}</span>
        </div>
    );
}
