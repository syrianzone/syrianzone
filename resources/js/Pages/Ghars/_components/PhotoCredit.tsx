import type { PlantImage } from '@/Domain/ghars/ghars';
import { cn } from '@/Lib/utils';

/**
 * The compact credit line under a plant photo in grids and advisor results.
 * The plant page shows the full linked credit (author page and license).
 */
export function PhotoCredit({
    image,
    className,
}: {
    image: Pick<PlantImage, 'author' | 'license'>;
    className?: string;
}) {
    return (
        <p className={cn('break-words text-[11px] leading-snug text-muted-foreground', className)}>
            تصوير <bdi>{image.author}</bdi>
            <span aria-hidden="true"> · </span>
            {image.license === 'Public domain' ? (
                'ملكية عامة'
            ) : (
                <bdi dir="ltr">{image.license}</bdi>
            )}
        </p>
    );
}
