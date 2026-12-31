import { memo } from 'react';
import { Link } from '@inertiajs/react';
import { Droplets, ShieldAlert, Sun } from 'lucide-react';
import { cn } from '@/Lib/utils';
import {
    CATEGORY_LABEL_ONE,
    WATER_LABELS,
    imageSrcSet,
    imageUrl,
    type PlantCardData,
} from '@/Domain/ghars/ghars';
import { CareLevelBadge, OriginBadge } from './Badges';
import { PhotoCredit } from './PhotoCredit';

/** The card's rendered width: one column on phones, up to four on wide screens. */
const CARD_SIZES = '(min-width: 1280px) 272px, (min-width: 1024px) 30vw, (min-width: 640px) 45vw, 100vw';

const SUN_SHORT = {
    full: 'شمس مباشرة',
    partial: 'شمس جزئية',
    shade: 'ظل / داخلي',
} as const;

export const PlantCard = memo(function PlantCard({
    plant,
    priority = false,
}: {
    plant: PlantCardData;
    priority?: boolean;
}) {
    const primarySun = plant.care.sunlight[0];

    return (
        <li
            className={cn(
                'group relative flex flex-col overflow-hidden rounded-2xl border border-border/70 bg-card transition-colors hover:border-foreground/25 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2 has-[:focus-visible]:ring-offset-background',
                !priority && '[content-visibility:auto] [contain-intrinsic-size:auto_360px]',
            )}
        >
            <div className="aspect-[4/3] overflow-hidden bg-muted">
                <img
                    src={imageUrl(plant.image, 500)}
                    srcSet={imageSrcSet(plant.image)}
                    sizes={CARD_SIZES}
                    alt=""
                    width={500}
                    height={375}
                    loading={priority ? 'eager' : 'lazy'}
                    fetchPriority={priority ? 'high' : 'auto'}
                    decoding="async"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
                />
            </div>
            <div className="flex flex-1 flex-col gap-3 p-4">
                <div className="space-y-0.5">
                    <p className="text-xs text-muted-foreground">{CATEGORY_LABEL_ONE[plant.category]}</p>
                    <h3 className="text-base font-bold leading-snug text-foreground">
                        <Link
                            href={`/ghars/${plant.slug}`}
                            prefetch
                            className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none"
                        >
                            {plant.nameAr}
                        </Link>
                    </h3>
                    <p className="text-xs text-muted-foreground">
                        <span className="italic" dir="ltr" lang="la">
                            {plant.scientific}
                        </span>
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                        <Sun className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        {SUN_SHORT[primarySun]}
                    </span>
                    <span className="inline-flex items-center gap-1">
                        <Droplets className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                        {WATER_LABELS[plant.care.waterNeed]}
                    </span>
                    {!plant.care.petAndChildSafe && (
                        <span className="inline-flex items-center gap-1 text-destructive">
                            <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                            تنبيه أمان
                        </span>
                    )}
                </div>

                <div className="mt-auto flex flex-wrap gap-1.5">
                    <OriginBadge origin={plant.originInSyria} />
                    <CareLevelBadge level={plant.care.careLevel} />
                </div>
                <PhotoCredit image={plant.image} className="border-t border-border/50 pt-2" />
            </div>
        </li>
    );
});
