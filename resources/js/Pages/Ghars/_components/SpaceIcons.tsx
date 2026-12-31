import { useEffect, useRef, useState } from 'react';
import { Blinds, CloudSun, Fence, Sofa, Trees } from 'lucide-react';
import { SPACE_LABELS, type Space } from '@/Domain/ghars/ghars';
import { cn } from '@/Lib/utils';

const SPACE_META: Record<Space, { Icon: typeof Sofa }> = {
    indoor: { Icon: Sofa },
    window: { Icon: Blinds },
    balcony: { Icon: Fence },
    rooftop: { Icon: CloudSun },
    garden: { Icon: Trees },
};

/**
 * Displays suitable growing spaces as interactive icons.
 * Hovering, focusing, or clicking/tapping an icon reveals its Arabic label.
 */
export function SpaceIcons({ spaces }: { spaces: Space[] }) {
    const [hovered, setHovered] = useState<Space | null>(null);
    const [pinned, setPinned] = useState<Space | null>(null);
    const containerRef = useRef<HTMLUListElement>(null);

    useEffect(() => {
        if (pinned === null) return;

        const handlePointerDown = (e: PointerEvent) => {
            if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
                setPinned(null);
            }
        };
        const handleKeyDown = (e: KeyboardEvent) => {
            if (e.key === 'Escape') setPinned(null);
        };

        document.addEventListener('pointerdown', handlePointerDown);
        document.addEventListener('keydown', handleKeyDown);
        return () => {
            document.removeEventListener('pointerdown', handlePointerDown);
            document.removeEventListener('keydown', handleKeyDown);
        };
    }, [pinned]);

    const active = pinned ?? hovered;

    return (
        <ul ref={containerRef} className="flex flex-wrap gap-2 pt-0.5">
            {spaces.map((space) => {
                const { Icon } = SPACE_META[space];
                const label = SPACE_LABELS[space];
                const isOpen = active === space;
                const isPinned = pinned === space;

                return (
                    <li key={space} className="relative flex justify-center">
                        <button
                            type="button"
                            aria-label={label}
                            aria-pressed={isPinned}
                            onMouseEnter={() => setHovered(space)}
                            onMouseLeave={() => setHovered((cur) => (cur === space ? null : cur))}
                            onFocus={() => setHovered(space)}
                            onBlur={() => setHovered((cur) => (cur === space ? null : cur))}
                            onClick={() => setPinned((cur) => (cur === space ? null : space))}
                            className={cn(
                                'flex h-9 w-9 items-center justify-center rounded-xl border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background',
                                isOpen
                                    ? 'border-primary/50 bg-primary/10 text-primary'
                                    : 'border-border/70 bg-muted/40 text-foreground hover:border-primary/40 hover:bg-primary/5 hover:text-primary',
                            )}
                        >
                            <Icon className="h-4 w-4" aria-hidden="true" />
                        </button>

                        {isOpen && (
                            <span
                                role="status"
                                className="pointer-events-none absolute bottom-full z-30 mb-2 whitespace-nowrap rounded-lg border border-border bg-popover px-2.5 py-1 text-xs font-medium text-popover-foreground shadow-md"
                            >
                                {label}
                            </span>
                        )}
                    </li>
                );
            })}
        </ul>
    );
}
