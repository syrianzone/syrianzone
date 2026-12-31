import { Badge } from '@/Components/ui/badge';
import { FEE_TIER_LABELS, SECTOR_LABELS } from '@/Domain/universities/helpers';
import type { UniversityFeeTier, UniversitySector } from '@/Domain/universities/types';
import { cn } from '@/Lib/utils';

const SECTOR_DOT: Record<UniversitySector, string> = {
    public: 'bg-primary',
    private: 'bg-chart-2',
    higher_institute: 'bg-chart-4',
    virtual: 'bg-chart-3',
};

export function SectorBadge({
    sector,
    className,
}: {
    sector: UniversitySector;
    className?: string;
}) {
    return (
        <Badge
            variant={sector === 'public' ? 'secondary' : 'outline'}
            className={cn('gap-1.5 font-medium', className)}
        >
            <span
                aria-hidden="true"
                className={cn('inline-block h-2 w-2 shrink-0 rounded-full', SECTOR_DOT[sector])}
            />
            <span>{SECTOR_LABELS[sector]}</span>
        </Badge>
    );
}

export function FeeTierBadge({
    tier,
    className,
}: {
    tier: UniversityFeeTier;
    className?: string;
}) {
    return (
        <Badge
            variant={tier === 'free' ? 'secondary' : 'outline'}
            className={cn('font-normal text-muted-foreground', tier === 'free' && 'text-foreground', className)}
        >
            {FEE_TIER_LABELS[tier]}
        </Badge>
    );
}
