import { useMemo, useState } from 'react';
import { Card } from '@/Components/ui/card';
import { FilterChip } from '@/Components/ui/filter-chip';
import { DirectorySmartSearch } from '@/Components/directory/DirectorySearch';
import { useDirectory } from '@/Components/directory/useDirectory';
import { useTabList } from '@/Lib/useTabList';
import { cn } from '@/Lib/utils';
import { AssemblyStage, type StageView } from './AssemblyStage';
import { DIMENSIONS, seatGroups, type Dim } from './dimensions';
import { memberCount } from './data';
import { memberFacets, memberKey, type HouseMember } from './roster';
import { MembersPanel } from './MembersPanel';
import { SeatLegend } from './SeatLegend';

const STATUS_LABEL: Record<string, string> = { active: 'نشط', resigned: 'مستقيل', dead: 'متوفى', inactive: 'غير نشط' };
const VIEWS: ReadonlyArray<{ id: StageView; label: string }> = [{ id: 'map', label: 'الخريطة' }, { id: 'hall', label: 'القاعة' }];

const statusOf = (member: HouseMember): string => member.status || 'active';
const nameOf = (member: HouseMember): string => member.name_ar;

/** The assembly in one place: the seats and the names answer to the same search, legend and map. */
export function AssemblyExplorer({ members }: { members: readonly HouseMember[] }) {
    const [view, setView] = useState<StageView>('map');
    const [dim, setDim] = useState<Dim>('selection');
    const [status, setStatus] = useState('active');
    const [hovered, setHovered] = useState<HouseMember | null>(null);
    const [selected, setSelected] = useState<HouseMember | null>(null);
    const [pointedRow, setPointedRow] = useState<HouseMember | null>(null);

    const facets = useMemo(() => memberFacets(members), [members]);
    const directory = useDirectory<HouseMember>({ items: members, searchText: nameOf, facets });
    const chosen = (key: Dim): string | null => directory.filters[key]?.[0] ?? null;
    const choose = (key: Dim, value: string | null) => {
        setSelected(null);
        directory.setFilters({ ...directory.filters, [key]: value ? [value] : [] });
    };

    const sitting = useMemo(() => members.filter((member) => statusOf(member) === 'active'), [members]);
    const groups = useMemo(() => seatGroups(sitting, dim), [sitting, dim]);
    const listed = directory.results.filter((member) => statusOf(member) === status);
    const matching = useMemo(() => new Set(directory.results.map(memberKey)), [directory.results]);
    const statuses = Object.keys(STATUS_LABEL).filter((key) => members.some((member) => statusOf(member) === key));

    const tabs = useTabList<StageView>({ ids: VIEWS.map(({ id }) => id), active: view, onChange: setView });
    const zoomed = view === 'map' ? chosen('governorate') : null;
    // The legend counts the seats in the picture. On the map every governorate already carries its own name and count.
    const inPicture = zoomed ? sitting.filter((member) => member.governorate_ar === zoomed) : sitting;
    const legend = view === 'map' && dim === 'governorate' ? [] : seatGroups(inPicture, dim);

    return (
        <Card className="overflow-hidden">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-border px-4 py-3">
                <div {...tabs.tabListProps} aria-label="شكل المجلس" className="inline-flex rounded-lg bg-muted p-1">
                    {VIEWS.map(({ id, label }) => (
                        <button
                            key={id}
                            {...tabs.tabProps(id)}
                            className={cn('h-8 rounded-md px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', view === id ? 'bg-card text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground')}
                        >
                            {label}
                        </button>
                    ))}
                </div>
                <div role="group" aria-label="لون المقاعد" className="flex flex-wrap gap-2">
                    {DIMENSIONS.map((dimension) => (
                        <FilterChip key={dimension.dim} active={dim === dimension.dim} onClick={() => setDim(dimension.dim)} className="min-h-8">
                            {dimension.label}
                        </FilterChip>
                    ))}
                </div>
            </div>

            <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_22.5rem]">
                <div {...tabs.panelProps(view)} className="focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
                    {/* On a low screen the whole country still fits under the page's head. */}
                    <div className="relative mx-auto lg:max-w-[max(34rem,calc((100dvh-16rem)*1.276))]">
                        <AssemblyStage
                            members={sitting}
                            dim={dim}
                            view={view}
                            matching={matching}
                            governorate={chosen('governorate')}
                            onGovernorate={(name) => choose('governorate', name)}
                            hovered={hovered}
                            selected={selected}
                            listed={pointedRow}
                            onHover={setHovered}
                            onSelect={setSelected}
                        />
                        <SeatLegend
                            groups={legend}
                            chosen={chosen(dim)}
                            onChoose={(key) => choose(dim, key)}
                            corner={view === 'map' && zoomed === null}
                        />
                    </div>
                </div>

                <section aria-labelledby="house-members" className="flex flex-col border-t border-border lg:border-s lg:border-t-0">
                    <div className="space-y-3 border-b border-border p-4">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <h2 id="house-members" className="text-lg font-bold">الأعضاء</h2>
                            <span aria-live="polite" className="text-sm tabular-nums text-muted-foreground">{memberCount(listed.length)}</span>
                        </div>
                        {statuses.length > 1 && (
                            <div className="flex flex-wrap gap-2">
                                {statuses.map((key) => (
                                    <FilterChip key={key} active={status === key} onClick={() => setStatus(key)}>{STATUS_LABEL[key]}</FilterChip>
                                ))}
                            </div>
                        )}
                        <DirectorySmartSearch
                            facets={directory.searchFacets}
                            value={directory.value}
                            onChange={(value) => { setSelected(null); directory.setValue(value); }}
                            placeholder="ابحث بالاسم"
                            ariaLabel="ابحث في قائمة الأعضاء"
                        />
                    </div>
                    <div className="relative min-h-0 flex-1">
                        <MembersPanel
                            members={listed}
                            groups={groups}
                            dim={dim}
                            active={hovered ?? pointedRow ?? selected}
                            selected={selected}
                            onHover={setPointedRow}
                            resetKey={`${status}|${directory.query}|${JSON.stringify(directory.filters)}`}
                        />
                    </div>
                </section>
            </div>
        </Card>
    );
}
