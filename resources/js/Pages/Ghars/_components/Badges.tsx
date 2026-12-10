import { Badge } from '@/Components/ui/badge';
import { cn } from '@/Lib/utils';
import {
    CARE_LEVEL_LABELS,
    ORIGIN_LABELS,
    type CareLevel,
    type OriginInSyria,
} from '@/Domain/ghars/ghars';
import { TIER_LABELS, type RecommendationTier } from '@/Domain/ghars/engine';

export function OriginBadge({ origin, className }: { origin: OriginInSyria; className?: string }) {
    const variant = origin === 'native' ? 'default' : origin === 'traditional' ? 'secondary' : 'outline';
    return (
        <Badge variant={variant} className={cn('whitespace-nowrap', className)}>
            {ORIGIN_LABELS[origin]}
        </Badge>
    );
}

export function CareLevelBadge({ level, className }: { level: CareLevel; className?: string }) {
    return (
        <Badge variant="outline" className={cn('whitespace-nowrap border-border font-medium text-foreground', className)}>
            {CARE_LEVEL_LABELS[level]}
        </Badge>
    );
}

export function TierBadge({ tier, className }: { tier: RecommendationTier; className?: string }) {
    const variant =
        tier === 'ideal'
            ? 'default'
            : tier === 'good'
              ? 'secondary'
              : tier === 'not-recommended'
                ? 'destructive'
                : 'outline';
    return (
        <Badge variant={variant} className={cn('whitespace-nowrap', className)}>
            {TIER_LABELS[tier]}
        </Badge>
    );
}
