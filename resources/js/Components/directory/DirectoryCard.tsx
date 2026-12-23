import type { ReactNode } from 'react';
import { Pencil, PencilLine } from 'lucide-react';
import { Card } from '@/Components/ui/card';
import { cn } from '@/Lib/utils';

/** Column steps keep a card near 220px wide, so names and descriptions fit without being cut. */
export function DirectoryCardGrid({ children }: { children: ReactNode }) {
    return (
        <div className="grid grid-cols-2 gap-3.5 sm:gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {children}
        </div>
    );
}

interface DirectoryCardProps {
    /** Logo or icon; it fills a square frame of one size on every card. */
    media: ReactNode;
    mediaClassName?: string;
    title: ReactNode;
    as?: 'h2' | 'h3';
    lang?: string;
    dir?: 'rtl' | 'ltr';
    badges?: ReactNode;
    description?: string | null;
    /** Link to the entry's own page, kept at one level across a row. */
    profileLink?: ReactNode;
    footer?: ReactNode;
    onSuggestEdit?: () => void;
    suggestLabel?: string;
    editHref?: string;
    editLabel?: string;
}

/**
 * One entry in a public directory. The card spans three rows of its grid and
 * borrows their heights, so names and link rows line up across each row
 * however long a neighbour's text is.
 */
export function DirectoryCard({
    media,
    mediaClassName,
    title,
    as: Heading = 'h2',
    lang,
    dir,
    badges,
    description,
    profileLink,
    footer,
    onSuggestEdit,
    suggestLabel,
    editHref,
    editLabel,
}: DirectoryCardProps) {
    return (
        <Card className="group relative row-span-3 grid grid-rows-subgrid gap-0 overflow-hidden rounded-2xl border border-border/60 bg-card/90 text-center shadow-xs transition-all duration-200 hover:border-primary/40 hover:shadow-sm">
            {editHref && (
                <a
                    href={editHref}
                    title="تعديل في لوحة التحكم"
                    aria-label={editLabel}
                    className="absolute start-2 top-2 z-10 inline-flex h-8 min-w-8 items-center justify-center gap-1 rounded-lg px-1.5 text-xs font-bold text-muted-foreground transition-colors hover:bg-primary hover:text-primary-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                    <Pencil className="size-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">تعديل</span>
                </a>
            )}
            {onSuggestEdit && (
                <button
                    type="button"
                    onClick={onSuggestEdit}
                    title="اقتراح تعديل"
                    aria-label={suggestLabel}
                    className="absolute end-2 top-2 z-10 inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                    <PencilLine className="size-3.5" aria-hidden="true" />
                </button>
            )}

            <div className="flex justify-center px-3 pt-5">
                <div
                    className={cn(
                        'size-20 overflow-hidden rounded-2xl bg-muted/40 ring-1 ring-border/60 sm:size-24',
                        mediaClassName,
                    )}
                >
                    {media}
                </div>
            </div>

            <div className="flex flex-col items-center px-3 pb-3.5 pt-3 sm:px-3.5">
                <Heading
                    lang={lang}
                    dir={dir}
                    className="text-balance text-sm font-bold leading-snug text-foreground transition-colors group-hover:text-primary sm:text-base"
                >
                    {title}
                </Heading>
                {badges}
                {description && (
                    <p lang={lang} dir={dir} className="mt-1.5 text-pretty text-xs leading-relaxed text-muted-foreground">
                        {description}
                    </p>
                )}
                {profileLink && <div className="mt-auto pt-2.5">{profileLink}</div>}
            </div>

            {footer && (
                <div className="mx-3 flex flex-wrap content-start justify-center gap-1 border-t border-border/50 py-3">
                    {footer}
                </div>
            )}
        </Card>
    );
}
