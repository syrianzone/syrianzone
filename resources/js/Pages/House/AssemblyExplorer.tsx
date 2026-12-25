import { lazy, Suspense, useDeferredValue, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { router, usePage, useRemember } from '@inertiajs/react';
import { FilterChip } from '@/Components/ui/filter-chip';
import { DirectorySmartSearch } from '@/Components/directory/DirectorySearch';
import { useDirectory } from '@/Components/directory/useDirectory';
import { getGovernorateNameAr } from '@/Domain/geography/governorates';
import type { SmartFilterValue } from '@/Lib/smartFilterSearch';
import { useIsMobile } from '@/Lib/useIsMobile';
import { useTabList } from '@/Lib/useTabList';
import { cn } from '@/Lib/utils';
import { AssemblyMap, GovernorateButton } from './AssemblyMap';
import { memberCount } from './data';
import { COLOR_DIMS, DIM_LABEL, groupOf, seatColor, seatGroups, toneOf, type Dim } from './dimensions';
import { birthYearOf, generationsLayout, NARROW_FRAME, WIDE_FRAME } from './generations';
import { GovernoratePanel, MemberLink } from './GovernoratePanel';
import { landLayout } from './land';
import { usePortraitSizes, type PortraitSize } from './portraits';
import { governorateIdOf, isSitting, memberFacets, memberKey, placeOf, standing, type HouseMember } from './roster';
import { MemberFace, SeatShapes, SeatSwatch } from './Seat';
import type { Shared } from './sharePicture';
import { hallLayout, mapLayout } from './tiles';
import { useSeatFlights } from './useSeatFlights';
import { SameYear, YourYear } from './YourYear';

const AssemblyShare = lazy(() => import('./AssemblyShare'));

/** The same members in four pictures: by number, by land, by how they were chosen, by age. */
const PLACES = [{ id: 'map', label: 'الخريطة' }, { id: 'land', label: 'الأرض' }, { id: 'hall', label: 'القاعة' }, { id: 'ages', label: 'الأجيال' }] as const;
type Place = (typeof PLACES)[number]['id'];

/** What a visitor chose; it survives the way to a member's page and back. */
interface View {
    dim: Dim;
    /** The legend's group whose members are lit. */
    group: string | null;
    search: SmartFilterValue;
    /** The reader's birth year. */
    year: number | null;
}

const START: View = { dim: 'selection', group: null, search: { search: '', filters: {}, sort: '' }, year: null };
const VIEW_KEY = 'house.view';
const PARAM = { governorate: 'governorate', place: 'view' };
const searchText = (member: HouseMember): string => `${member.name_ar} ${placeOf(member)}`;

/** The page's address with one thing changed; null takes it out. */
function addressWith(param: string, value: string | null): string {
    const { pathname, search, hash } = window.location;
    const params = new URLSearchParams(search);
    if (value) params.set(param, value);
    else params.delete(param);
    return `${pathname}${params.size ? `?${params}` : ''}${hash}`;
}

/** The page's one picture: Syria made of its members, the hall they sit in, or one governorate up close. */
export function AssemblyExplorer({ title, members }: { title: string; members: readonly HouseMember[] }) {
    const { url } = usePage();
    const sitting = useMemo(() => members.filter(isSitting), [members]);
    const map = useMemo(() => mapLayout(sitting), [sitting]);
    const [view, setView] = useRemember<View>(START, VIEW_KEY);
    const { dim, group, year } = view;
    // The slider moves at once; the picture follows as fast as the device can.
    const seatedYear = useDeferredValue(year);
    const change = (next: Partial<View>) => setView((now) => ({ ...now, ...next }));
    const [pointed, setPointed] = useState<string | null>(null);
    const [picked, setPicked] = useState<string | null>(null);
    const [dawn, setDawn] = useState(() => router.restore(VIEW_KEY) === undefined);
    const [asked] = useState(() => new URLSearchParams(url.split('#')[0].split('?')[1]));
    const [place, setPlace] = useState<Place>(() => PLACES.find(({ id }) => id === asked.get(PARAM.place))?.id ?? 'map');
    const [open, setOpen] = useState<string | null>(() => {
        const governorate = asked.get(PARAM.governorate);
        return governorate && Object.hasOwn(map.areas, governorate) ? governorate : null;
    });
    const [shared, setShared] = useState<Shared | null>(null);
    const onPicture = useMemo(() => (shared && 'governorate' in shared
        ? sitting.filter((member) => governorateIdOf(member.governorate_ar) === shared.governorate)
        : sitting), [shared, sitting]);
    const photos = usePortraitSizes(true);
    const phone = useIsMobile();

    const groups = useMemo(() => seatGroups(sitting, dim), [sitting, dim]);
    const [onLand, inHall, byAge] = [place === 'land', place === 'hall', place === 'ages'];
    const land = useMemo(() => (onLand ? landLayout(sitting, map) : null), [onLand, sitting, map]);
    const hall = useMemo(() => (inHall
        ? hallLayout(groups.map(({ key }) => sitting.filter((member) => groupOf(member, dim) === key)), map)
        : null), [inHall, groups, sitting, dim, map]);
    const ages = useMemo(() => (byAge
        ? generationsLayout(sitting, phone ? NARROW_FRAME : { ...WIDE_FRAME, width: map.width, height: map.height }, seatedYear)
        : null), [byAge, sitting, phone, map, seatedYear]);
    const raised = useMemo(() => new Set([
        ...(pointed ? [pointed] : []),
        ...(byAge && seatedYear ? sitting.filter((member) => birthYearOf(member) === seatedYear).map(memberKey) : []),
    ]), [pointed, byAge, seatedYear, sitting]);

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
    // Bring the new picture's top out from under the site's header before the seats measure where they fly to.
    useLayoutEffect(() => {
        const from = left.current;
        left.current = open;
        if (from === undefined || from === open || !stage.current) return;
        const clear = Number.parseFloat(getComputedStyle(stage.current).scrollMarginTop);
        if (stage.current.getBoundingClientRect().top < clear) stage.current.scrollIntoView({ behavior: 'instant' });
        const target = open
            ? heading.current
            : [...stage.current.querySelectorAll<HTMLElement>(`[data-governorate="${from}"]`)].find((button) => button.offsetParent);
        target?.focus({ preventScroll: true });
    }, [open]);
    const watchSeats = useSeatFlights(stage, `${open ?? place}|${inHall ? dim : ''}|${byAge ? seatedYear : ''}`);
    const beforeFlight = (small = false) => {
        watchSeats(small);
        setDawn(false);
    };

    const show = (governorate: string | null, member: string | null = null) => {
        beforeFlight();
        setOpen(governorate);
        setPicked(member);
        // A step in the browser's history: Back closes a governorate, and finds it again from a member's page.
        router.push({ url: addressWith(PARAM.governorate, governorate), preserveState: true, preserveScroll: true });
    };
    const tabs = useTabList<Place>({
        ids: PLACES.map(({ id }) => id),
        active: place,
        onChange: (next) => {
            beforeFlight();
            setPlace(next);
            router.replace({ url: addressWith(PARAM.place, next === 'map' ? null : next), preserveState: true, preserveScroll: true });
        },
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
                        photo={photos.card}
                        headingRef={heading}
                        onBack={() => show(null)}
                        onShare={() => setShared({ governorate: open, name: getGovernorateNameAr(open) })}
                    >
                        <SmallMap members={sitting} map={map} open={open} />
                    </GovernoratePanel>
                </>
            ) : (
                <div className="grid lg:min-h-[690px] lg:grid-cols-[minmax(0,372px)_minmax(0,1fr)] lg:grid-rows-[auto_auto_auto_1fr]">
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
                            menuClassName="sz-assembly-stage bg-none! bg-popover supports-[backdrop-filter]:bg-popover [color-scheme:dark]"
                        />
                        {directory.isFiltered && (
                            <>
                                <p aria-live="polite" className="mt-3 text-sm text-muted-foreground">{found.length ? memberCount(found.length) : 'لا توجد نتائج'}</p>
                                <Names members={found} photo={photos.card && 'small'} onPoint={setPointed} />
                            </>
                        )}
                    </div>

                    <div {...tabs.tabListProps} aria-label="مكان الأعضاء" className="mx-4 mt-4 flex rounded-xl bg-card p-1 sm:w-fit lg:ms-7 lg:mt-8">
                        {PLACES.map(({ id, label }) => (
                            <button
                                key={id}
                                {...tabs.tabProps(id)}
                                className={cn('h-10 flex-1 rounded-lg px-1 text-sm sm:px-4 font-bold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', place === id ? 'bg-foreground text-background' : 'text-muted-foreground hover:text-foreground')}
                            >
                                {label}
                            </button>
                        ))}
                    </div>

                    <div
                        {...tabs.panelProps(place)}
                        className={cn('pb-4 pt-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring md:ps-6 lg:col-start-2 lg:row-span-4 lg:row-start-1', byAge ? 'px-4 md:pe-12 lg:pb-7 lg:pt-7' : 'px-3 md:pb-12 md:pe-24 md:pt-14 lg:flex lg:h-[690px] lg:flex-col lg:justify-center lg:py-0 lg:pt-4')}
                    >
                        {byAge && (
                            <YourYear
                                members={sitting}
                                year={year}
                                onYear={(next) => { beforeFlight(true); change({ year: next }); }}
                                onShare={() => year && setShared({ year })}
                            />
                        )}
                        <AssemblyMap members={sitting} layout={land ?? hall ?? ages ?? map} dim={dim} lit={lit} raised={raised} photo={photos.map} dawn={dawn} onOpen={show} />
                    </div>

                    {byAge && seatedYear !== null && <SameYear members={sitting} year={seatedYear} photo={photos.card} className="px-4 pb-7 lg:col-start-1 lg:row-start-4 lg:pe-4 lg:ps-7" />}

                    <div className="px-4 pb-5 lg:row-start-3 lg:pe-4 lg:ps-7 lg:pt-5">
                        <div role="group" aria-label="لون الأعضاء" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap lg:grid">
                            {COLOR_DIMS.map((option) => (
                                <FilterChip key={option} active={dim === option} onClick={() => { beforeFlight(); change({ dim: option, group: null }); }} className="min-h-10 justify-center px-3">
                                    {DIM_LABEL[option]}
                                </FilterChip>
                            ))}
                        </div>
                        <div role="group" aria-label={DIM_LABEL[dim]} className="mt-3 grid grid-cols-[auto_auto] gap-x-2 min-[350px]:grid-cols-2 min-[390px]:grid-cols-[auto_auto]">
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
                        {group && !directory.isFiltered && <Names members={found} photo={photos.card && 'small'} onPoint={setPointed} />}
                    </div>

                    {/* On a wide screen the map and the land carry these names themselves. */}
                    <ul aria-label="المحافظات" className={cn('flex flex-wrap gap-2 px-4 pb-6 lg:col-span-2 lg:row-start-5 lg:px-7 lg:pb-7', !inHall && !byAge && 'md:hidden')}>
                        {counts.map(({ id, count }) => (
                            <li key={id}><GovernorateButton id={id} count={count} onOpen={show} className="h-11 border border-border bg-card px-3.5 text-[15px]" /></li>
                        ))}
                    </ul>
                </div>
            )}
            {shared && (
                <Suspense fallback={null}>
                    <AssemblyShare
                        shared={shared}
                        members={onPicture}
                        stage={stage}
                        onClose={() => setShared(null)}
                    />
                </Suspense>
            )}
        </section>
    );
}

/** The names behind the lit tiles. */
function Names({ members, photo, onPoint }: { members: readonly HouseMember[]; photo: PortraitSize | null; onPoint: (key: string | null) => void }) {
    if (!members.length) return null;
    return (
        <ul className="-mx-2 mt-1 max-h-60 overflow-y-auto overscroll-contain" onPointerLeave={() => onPoint(null)}>
            {members.map((member) => (
                <li key={memberKey(member)} onPointerEnter={() => onPoint(memberKey(member))} onFocus={() => onPoint(memberKey(member))} onBlur={() => onPoint(null)} className="relative flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-foreground/10">
                    <MemberFace member={member} photo={photo} className="w-9" />
                    <span className="min-w-0">
                        <MemberLink member={member} className="block text-sm font-bold leading-snug after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring" />
                        <span className="block text-xs leading-relaxed text-muted-foreground">{[placeOf(member), standing(member)].filter(Boolean).join(' · ')}</span>
                    </span>
                </li>
            ))}
        </ul>
    );
}

function SmallMap({ members, map, open }: { members: readonly HouseMember[]; map: ReturnType<typeof mapLayout>; open: string }) {
    return (
        <svg viewBox={`0 0 ${map.width.toFixed(1)} ${map.height.toFixed(1)}`} className="block w-full overflow-visible">
            {members.map((member) => {
                const spot = map.spots.get(memberKey(member));
                const here = governorateIdOf(member.governorate_ar) === open;
                return spot && (
                    <use key={memberKey(member)} href="#seat" x={spot.x.toFixed(1)} y={spot.y.toFixed(1)} opacity={here ? 1 : 0.55}
                        style={here ? { '--seat': 'hsl(var(--foreground))' } as CSSProperties : seatColor(toneOf(member.selection_method))} />
                );
            })}
        </svg>
    );
}
