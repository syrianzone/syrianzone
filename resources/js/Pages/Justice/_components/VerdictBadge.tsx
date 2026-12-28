import { Badge } from '@/Components/ui/badge';
import { cn } from '@/Lib/utils';

export type VerdictCategory = 'death' | 'life' | 'prison' | 'trial';
export type VerdictPresence = 'in_person' | 'in_absentia' | 'public_trial';

export const PRESENCE_LABEL: Record<VerdictPresence, string> = {
    in_person: 'وجاهي',
    in_absentia: 'غيابي',
    public_trial: 'جلسة علنية',
};

export const VERDICT_CATEGORY_LABEL: Record<VerdictCategory, string> = {
    death: 'إعدام',
    life: 'مؤبد',
    prison: 'سجن',
    trial: 'قيد المحاكمة',
};

export function VerdictBadge({
    category,
    label,
    presence,
}: {
    category: VerdictCategory;
    label: string;
    presence: VerdictPresence;
}) {
    const tone =
        category === 'death'
            ? 'border-destructive/40 bg-destructive/10 text-destructive'
            : category === 'trial'
              ? 'border-warning/50 bg-warning/15 text-foreground'
              : 'border-primary/30 bg-primary/10 text-primary';

    return (
        <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="outline" className={cn('font-bold', tone)}>
                {label}
            </Badge>
            <Badge variant="secondary" className="font-medium">
                {PRESENCE_LABEL[presence]}
            </Badge>
        </div>
    );
}
