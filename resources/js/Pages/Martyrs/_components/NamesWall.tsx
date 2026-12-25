import { useEffect, useMemo, useState } from 'react';
import DirectoryResultCount from '@/Components/directory/DirectoryResultCount';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import { PageShell } from '@/Components/layout';
import { DETERRENCE_NAMES, martyrCountLabel } from '@/Domain/martyrs/martyrs';
import { matchesFilterText } from '@/Lib/smartFilterSearch';
import { Hall, HallBlock } from './Hall';

/** 432 names make eighteen full slabs. */
const PER_SLAB = 24;

/** Results offered as buttons; the slabs mark every one. */
const SHOWN = 8;

const NAMES = DETERRENCE_NAMES.map((name, index) => ({ name, index, slab: Math.floor(index / PER_SLAB) }));
const SLABS = Array.from({ length: Math.ceil(NAMES.length / PER_SLAB) }, (_, slab) => NAMES.slice(slab * PER_SLAB, (slab + 1) * PER_SLAB));

/** The fallen of «ردع العدوان» on lit slabs; a search walks to the name and marks it. */
export function NamesWall() {
    const [query, setQuery] = useState('');
    const [target, setTarget] = useState<{ index: number } | null>(null);
    const term = query.trim();
    const matches = useMemo(() => (term.length > 1 ? NAMES.filter(({ name }) => matchesFilterText(name, term)) : []), [term]);
    const marked = useMemo(() => new Set(matches.map(({ index }) => index)), [matches]);

    useEffect(() => {
        if (matches.length > 0) setTarget({ index: matches[0].slab });
    }, [matches]);

    return (
        <div className="grid grid-cols-1">
            <PageShell className="relative z-10 grid gap-3">
                <div className="flex flex-wrap items-center gap-3">
                    <DirectorySearch
                        value={query}
                        onChange={setQuery}
                        ariaLabel="ابحث في أسماء شهداء ردع العدوان"
                        placeholder="ابحث عن اسم..."
                        className="max-w-md"
                    />
                    {term.length > 1 && (
                        <DirectoryResultCount>{matches.length > 0 ? martyrCountLabel(matches.length) : 'لا اسم مطابقاً'}</DirectoryResultCount>
                    )}
                </div>
                {matches.length > 0 && (
                    <ul aria-label="نتائج البحث" className="flex flex-wrap gap-2">
                        {matches.slice(0, SHOWN).map(({ name, index, slab }) => (
                            <li key={index}>
                                <button
                                    type="button"
                                    onClick={() => setTarget({ index: slab })}
                                    className="min-h-8 rounded-md border border-input px-3 py-1 text-sm hover:bg-accent"
                                >
                                    {name} <span className="text-xs text-muted-foreground">اللوح {slab + 1}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            </PageShell>

            <Hall
                label="ألواح أسماء شهداء ردع العدوان"
                count={SLABS.length}
                pace={6000}
                paused={matches.length > 0}
                target={target}
                className="hall--wide"
            >
                {SLABS.map((names, slab) => (
                    <HallBlock key={slab}>
                        <div className="flex h-full flex-col px-4 pb-3 pt-3.5 md:px-5 md:pb-4 md:pt-4">
                            <p className="flex items-end justify-between border-b border-border pb-2.5 md:pb-3">
                                <span className="font-display text-base font-extrabold leading-tight md:text-xl">شهداء ردع العدوان</span>
                                <span className="font-display text-3xl font-extrabold leading-none tabular-nums text-muted-foreground">
                                    <span className="sr-only">اللوح </span>
                                    {slab + 1}
                                </span>
                            </p>
                            <ul className="mt-2 grid flex-1 grid-flow-col grid-cols-2 grid-rows-[repeat(12,minmax(0,1fr))] gap-x-3 md:gap-x-4">
                                {names.map(({ name, index }) => (
                                    <li key={index} className="flex items-center font-display text-xs font-semibold leading-[1.15] md:text-sm">
                                        {marked.has(index) ? <mark className="martyr-mark">{name}</mark> : name}
                                    </li>
                                ))}
                            </ul>
                        </div>
                    </HallBlock>
                ))}
            </Hall>
        </div>
    );
}
