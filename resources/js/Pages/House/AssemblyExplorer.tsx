import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { router, usePage, useRemember } from '@inertiajs/react';
import { FilterChip } from '@/Components/ui/filter-chip';
import { DirectorySmartSearch } from '@/Components/directory/DirectorySearch';
import { useDirectory } from '@/Components/directory/useDirectory';
import { getGovernorateNameAr } from '@/Domain/geography/governorates';
import type { SmartFilterValue } from '@/Lib/smartFilterSearch';
import { useTabList } from '@/Lib/useTabList';
import { cn } from '@/Lib/utils';
import { shareOrCopy } from '@/Lib/webShare';
import { AssemblyMap, GovernorateButton } from './AssemblyMap';
import { memberCount } from './data';
import { COLOR_DIMS, DIM_LABEL, groupOf, seatColor, seatGroups, toneOf, type Dim } from './dimensions';
import { GovernoratePanel, MemberLink } from './GovernoratePanel';
import { governorateIdOf, isSitting, memberFacets, memberKey, placeOf, standing, type HouseMember } from './roster';
import { SeatShapes, SeatSwatch } from './Seat';
import { hallLayout, mapLayout } from './tiles';
import { useSeatFlights } from './useSeatFlights';

const PLACES = [{ id: 'map', label: 'الخريطة' }, { id: 'hall', label: 'القاعة' }] as const;
type Place = (typeof PLACES)[number]['id'];

/** What a visitor chose; it survives the way to a member's page and back. */
interface View {
    place: Place;
    dim: Dim;
    /** The legend's group whose members are lit. */
    group: string | null;
    search: SmartFilterValue;
}

const START: View = { place: 'map', dim: 'selection', group: null, search: { search: '', filters: {}, sort: '' } };
const VIEW_KEY = 'house.view';
const PARAM = 'governorate';
const searchText = (member: HouseMember): string => `${member.name_ar} ${placeOf(member)}`;

function addressOf(governorate: string | null): URL {
    const url = new URL(window.location.href);
    if (governorate) url.searchParams.set(PARAM, governorate);
    else url.searchParams.delete(PARAM);
    return url;
}

/** The page's one picture: Syria made of its members, the hall they sit in, or one governorate up close. */
export function AssemblyExplorer({ title, members }: { title: string; members: readonly HouseMember[] }) {
    const { url } = usePage();
    const sitting = useMemo(() => members.filter(isSitting), [members]);
    const map = useMemo(() => mapLayout(sitting), [sitting]);
    const [view, setView] = useRemember<View>(START, VIEW_KEY);
    const { place, dim, group } = view;
    const change = (next: Partial<View>) => setView((now) => ({ ...now, ...next }));
    const [pointed, setPointed] = useState<string | null>(null);
    const [picked, setPicked] = useState<string | null>(null);
    const [dawn, setDawn] = useState(() => router.restore(VIEW_KEY) === undefined);
    const [open, setOpen] = useState<string | null>(() => {
        const asked = new URLSearchParams(url.split('#')[0].split('?')[1]).get(PARAM);
        return asked && map.areas[asked] ? asked : null;
    });

    const groups = useMemo(() => seatGroups(sitting, dim), [sitting, dim]);
    const hall = useMemo(() => (place === 'hall'
        ? hallLayout(groups.map(({ key }) => sitting.filter((member) => groupOf(member, dim) === key)), map)
        : null), [place, groups, sitting, dim, map]);

    const facets = useMemo(() => memberFacets(members), [members]);
    const directory = useDirectory<HouseMember>({ items: members, searchText, facets, initialQuery: view.search.search, initialFilters: view.search.filters });
    const found = useMemo(() => {
        const list = directory.isFiltered ? directory.results : sitting;
        return group ? list.filter((member) => isSitting(member) && groupOf(member, dim) === group) : list;
    }, [directory.isFiltered, directory.results, sitting, group, dim]);
    const lit = useMemo(() => (directory.isFiltered || group ? new Set(found.map(memberKey)) : null), [directory.isFiltered, group, found]);

    const stage = useRef<HTMLElement>(null);
    const heading = useRef<HTMLHeadingElement>(null);
    const left = useRef<string | null | undefined>(undefined);
    // Bring the new picture's top into view before the seats measure where they fly to.
    useLayoutEffect(() => {
        const from = left.current;
        left.current = open;
        if (from === undefined || from === open || !stage.current) return;
        if (stage.current.getBoundingClientRect().top < 0) stage.current.scrollIntoView({ behavior: 'instant' });
        const target = open
            ? heading.current
            : [...stage.current.querySelectorAll<HTMLElement>(`[data-governorate="${from}"]`)].find((button) => button.offsetParent);
        target?.focus({ preventScroll: true });
    }, [open]);
    const watchSeats = useSeatFlights(stage, `${open ?? place}|${place === 'hall' ? dim : ''}`);
    const beforeFlight = () => {
        watchSeats();
        setDawn(false);
    };

    const show = (governorate: string | null, member: string | null = null) => {
        beforeFlight();
        setOpen(governorate);
        setPicked(member);
        // A step in the browser's history: Back closes a governorate, and finds it again from a member's page.
        const { pathname, search, hash } = addressOf(governorate);
        router.push({ url: `${pathname}${search}${hash}`, preserveState: true, preserveScroll: true });
    };
    const tabs = useTabList<Place>({
        ids: PLACES.map(({ id }) => id),
        active: place,
        onChange: (next) => { beforeFlight(); change({ place: next }); },
    });

    const counts = Object.keys(map.areas)
        .map((id) => ({ id, count: sitting.filter((member) => governorateIdOf(member.governorate_ar) === id).length }))
        .sort((a, b) => b.count - a.count);
    const inOpen = members.filter((member) => open !== null && governorateIdOf(member.governorate_ar) === open);

    return (
        <section ref={stage} aria-label="خريطة أعضاء مجلس الشعب" className="sz-assembly-stage [color-scheme:dark] scroll-mt-[calc(var(--sz-navbar-h)+0.5rem)] overflow-clip rounded-2xl bg-background text-foreground">
            <SeatShapes />
            {open ? (
                <>
                    <h1 className="sr-only">{title}</h1>
                    <GovernoratePanel
                        name={getGovernorateNameAr(open)}
                        members={inOpen.filter(isSitting)}
                        former={inOpen.filter((member) => !isSitting(member))}
                        picked={picked}
                        headingRef={heading}
                        onBack={() => show(null)}
                        onShare={() => void shareOrCopy({ title: `أعضاء مجلس الشعب عن محافظة ${getGovernorateNameAr(open)}`, url: addressOf(open).href })}
                    >
                        <SmallMap members={sitting} map={map} open={open} />
                    </GovernoratePanel>
                </>
            ) : (
                <div className="grid lg:min-h-[640px] lg:grid-cols-[minmax(0,372px)_minmax(0,1fr)] lg:grid-rows-[auto_auto_1fr]">
                    <div className="px-4 pt-5 lg:pe-4 lg:ps-7 lg:pt-9">
                        <h1 className="font-display text-[1.75rem] font-extrabold leading-tight text-balance lg:text-4xl lg:leading-tight">{title}</h1>
                        <p className="mt-1 text-muted-foreground lg:text-lg">{memberCount(sitting.length)}</p>
                        <DirectorySmartSearch
                            facets={directory.searchFacets}
                            value={directory.value}
                            onChange={(search) => { directory.setValue(search); change({ search }); }}
                            placeholder="ابحث بالاسم أو المحافظة"
                            ariaLabel="ابحث في أعضاء المجلس"
                            className="mt-4"
                        />
                        {directory.isFiltered && (
                            <>
                                <p aria-live="polite" className="mt-3 text-sm text-muted-foreground">{found.length ? memberCount(found.length) : 'لا توجد نتائج'}</p>
                                <Names members={found} onPoint={setPointed} />
                            </>
                        )}
                    </div>

                    <div {...tabs.tabListProps} aria-label="مكان الأعضاء" className="mx-4 mt-4 inline-flex w-fit rounded-xl bg-card p-1 lg:ms-7 lg:mt-8">
                        {PLACES.map(({ id, label }) => (
                            <button
                                key={id}
                                {...tabs.tabProps(id)}
                                className={cn('h-9 rounded-lg px-5 text-sm font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', place === id ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}
                            >
                                {label}
                            </button>
                        ))}
                    </div>

                    <div
                        {...tabs.panelProps(place)}
                        className="px-3 pb-4 pt-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:pb-12 md:ps-6 md:pe-24 md:pt-14 lg:col-start-2 lg:row-span-3 lg:row-start-1 lg:flex lg:h-[640px] lg:flex-col lg:justify-center lg:py-0 lg:pt-4"
                    >
                        <AssemblyMap members={sitting} map={map} hall={hall} dim={dim} lit={lit} pointed={pointed} dawn={dawn} onOpen={show} />
                    </div>

                    <div className="px-4 pb-5 lg:pb-7 lg:pe-4 lg:ps-7 lg:pt-5">
                        <div role="group" aria-label="لون الأعضاء" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap lg:grid">
                            {COLOR_DIMS.map((option) => (
                                <FilterChip key={option} active={dim === option} onClick={() => { beforeFlight(); change({ dim: option, group: null }); }} className="min-h-10 justify-center px-3">
                                    {DIM_LABEL[option]}
                                </FilterChip>
                            ))}
                        </div>
                        <div role="group" aria-label={DIM_LABEL[dim]} className="mt-3 grid grid-cols-2 gap-x-2">
                            {groups.map(({ key, label, count }) => (
                                <button
                                    key={key}
                                    type="button"
                                    aria-pressed={group === key}
                                    onClick={() => change({ group: group === key ? null : key })}
                                    className={cn('flex min-h-11 items-center gap-1.5 rounded-lg px-1.5 text-start min-[350px]:gap-2 min-[350px]:px-2 transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', group === key && 'bg-foreground/10')}
                                >
                                    <SeatSwatch group={key} />
                                    <b className="font-display text-2xl font-extrabold leading-none tabular-nums">{count}</b>
                                    <span className="text-sm">{label}</span>
                                </button>
                            ))}
                        </div>
                        {group && !directory.isFiltered && <Names members={found} onPoint={setPointed} />}
                    </div>

                    <ul aria-label="المحافظات" className="flex flex-wrap gap-2 px-4 pb-6 md:hidden">
                        {counts.map(({ id, count }) => (
                            <li key={id}><GovernorateButton id={id} count={count} onOpen={show} className="h-11 border border-border bg-card px-3.5 text-[15px]" /></li>
                        ))}
                    </ul>
                </div>
            )}
        </section>
    );
}

/** The names behind the lit tiles. */
function Names({ members, onPoint }: { members: readonly HouseMember[]; onPoint: (key: string | null) => void }) {
    if (!members.length) return null;
    return (
        <ul className="-mx-2 mt-1 max-h-60 overflow-y-auto overscroll-contain" onPointerLeave={() => onPoint(null)}>
            {members.map((member) => (
                <li key={memberKey(member)} onPointerEnter={() => onPoint(memberKey(member))} onFocus={() => onPoint(memberKey(member))} onBlur={() => onPoint(null)} className="relative rounded-lg px-2 py-2 hover:bg-foreground/10">
                    <MemberLink member={member} className="block text-sm font-bold leading-snug after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring" />
                    <span className="block text-xs leading-relaxed text-muted-foreground">{[placeOf(member), standing(member)].filter(Boolean).join(' · ')}</span>
                </li>
            ))}
        </ul>
    );
}

function SmallMap({ members, map, open }: { members: readonly HouseMember[]; map: ReturnType<typeof mapLayout>; open: string }) {
    return (
        <svg viewBox={`0 0 ${map.width.toFixed(1)} ${map.height.toFixed(1)}`} data-country="" className="block w-full overflow-visible">
            {members.map((member) => {
                const spot = map.spots.get(memberKey(member));
                const here = governorateIdOf(member.governorate_ar) === open;
                return spot && (
                    <use key={memberKey(member)} href="#seat-tile" x={spot.x.toFixed(1)} y={spot.y.toFixed(1)} opacity={here ? 1 : 0.55}
                        style={here ? { '--seat': 'hsl(var(--foreground))' } as React.CSSProperties : seatColor(toneOf(member.selection_method))} />
                );
            })}
        </svg>
    );
}
