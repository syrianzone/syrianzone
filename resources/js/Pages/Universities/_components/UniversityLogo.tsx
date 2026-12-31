import { useState } from 'react';
import { mediaUrl } from '@/Lib/media';
import { cn } from '@/Lib/utils';
import { universityInitials } from '@/Domain/universities/helpers';
import type { UniversitySector } from '@/Domain/universities/types';

const SECTOR_SURFACE: Record<UniversitySector, string> = {
    public: 'bg-primary/10 text-primary border-primary/20',
    private: 'bg-secondary text-secondary-foreground border-border',
    higher_institute: 'bg-accent text-accent-foreground border-border',
    virtual: 'bg-muted text-foreground border-border',
};

export function UniversityLogo({
    logoUrl,
    nameAr,
    shortName,
    sector,
    size = 'md',
    className,
}: {
    logoUrl: string | null;
    nameAr: string;
    shortName?: string | null;
    sector: UniversitySector;
    size?: 'sm' | 'md' | 'lg';
    className?: string;
}) {
    const [failed, setFailed] = useState(false);
    const resolved = logoUrl
        ? logoUrl.startsWith('http://') || logoUrl.startsWith('https://') || logoUrl.startsWith('/')
            ? logoUrl
            : mediaUrl(logoUrl)
        : null;

    const dims =
        size === 'lg'
            ? 'h-20 w-20 rounded-2xl text-xl'
            : size === 'sm'
              ? 'h-9 w-9 rounded-lg text-xs'
              : 'h-12 w-12 rounded-xl text-sm';

    if (resolved && !failed) {
        return (
            <div
                className={cn(
                    'flex shrink-0 items-center justify-center overflow-hidden border border-border/70 bg-background p-1.5',
                    dims,
                    className,
                )}
            >
                <img
                    src={resolved}
                    alt={`شعار ${nameAr}`}
                    loading="lazy"
                    decoding="async"
                    onError={() => setFailed(true)}
                    className="h-full w-full object-contain"
                />
            </div>
        );
    }

    return (
        <div
            aria-hidden="true"
            className={cn(
                'flex shrink-0 items-center justify-center border font-display font-extrabold tracking-tight',
                dims,
                SECTOR_SURFACE[sector],
                className,
            )}
        >
            <span>{universityInitials(nameAr, shortName)}</span>
        </div>
    );
}
