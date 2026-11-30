import type { ReactNode } from 'react';
import { CardGrid } from '@/Components/layout';
import { cn } from '@/Lib/utils';
import { ABROAD_KINDS } from '@/Domain/abroad/vocabulary';
import type { AbroadResource } from '../_lib/types';
import { ResourceCard } from './ResourceCard';

/**
 * Resources grouped by who runs them, one section per kind in the
 * vocabulary's order. `emptyKind` renders in place of a kind with no rows
 * (the "no Syrian mission listed" note on a country page).
 *
 * Every section after the first starts below the fold, so it skips rendering
 * until it nears the viewport (`content-visibility: auto`, paired with
 * `contain-intrinsic-size` so the scrollbar does not jump), as Modern Web
 * Guidance recommends for long content pages.
 */
export function ResourceSections({
    resources,
    headingLevel = 'h2',
    emptyKind,
    onSuggestEdit,
}: {
    resources: AbroadResource[];
    headingLevel?: 'h2' | 'h3';
    emptyKind?: Partial<Record<string, ReactNode>>;
    onSuggestEdit?: (resource: AbroadResource) => void;
}) {
    const Heading = headingLevel;

    return (
        <div className="grid gap-9">
            {ABROAD_KINDS.filter(
                (kind) => emptyKind?.[kind.key] || resources.some((resource) => resource.kind === kind.key),
            ).map((kind, index) => {
                const rows = resources.filter((resource) => resource.kind === kind.key);
                const empty = emptyKind?.[kind.key];

                return (
                    <section
                        key={kind.key}
                        aria-labelledby={`kind-${kind.key}`}
                        className={cn(
                            'grid gap-3.5',
                            index > 0 && '[contain-intrinsic-size:auto_none_auto_640px] [content-visibility:auto]',
                        )}
                    >
                        <Heading id={`kind-${kind.key}`} className="font-display text-xl font-extrabold text-foreground">
                            {kind.labelAr}
                        </Heading>
                        {rows.length > 0 ? (
                            <CardGrid>
                                {rows.map((resource) => (
                                    <ResourceCard
                                        key={resource.slug}
                                        resource={resource}
                                        headingLevel={headingLevel === 'h2' ? 'h3' : 'h4'}
                                        onSuggestEdit={onSuggestEdit}
                                    />
                                ))}
                            </CardGrid>
                        ) : (
                            empty
                        )}
                    </section>
                );
            })}
        </div>
    );
}
