import { useMemo, useState } from 'react';
import { Link } from '@inertiajs/react';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/Components/ui/accordion';
import { Card, CardContent, CardHeader, CardTitle } from '@/Components/ui/card';
import { TableCell, TableHead, TableRow } from '@/Components/ui/table';
import { ResponsiveTable } from '@/Components/directory/ResponsiveTable';
import { Badge } from '@/Components/ui/badge';
import { FilterChip } from '@/Components/ui/filter-chip';
import { Facebook, Twitter } from '@/Components/ui/icons';
import type { SmartFilterValue } from '@/Lib/smartFilterSearch';
import type { DirectoryFacet } from '@/Components/directory/useDirectory';
import { DirectorySmartSearch } from '@/Components/directory/DirectorySearch';
import { ProgressiveListFooter } from '@/Components/directory/ProgressiveListFooter';
import { useDirectory } from '@/Components/directory/useDirectory';
import { useProgressiveList } from '@/Lib/useProgressiveList';
import type { Member2026 } from './members2026';
import { memberCount } from './data';
import { AGE_LABEL, ageGroupOf, SOCIAL_LABEL, socialGroupOf } from './ParliamentChart2026';

const STATUS_LABEL: Record<string, string> = { active: 'نشط', resigned: 'مستقيل', dead: 'متوفى', inactive: 'غير نشط' };

const memberSearchText = (member: Member2026) => member.name_ar;

interface TableFilters {
    gov: string;
    gender: string;
    selection: string;
    age: string;
    social: string;
    onGov: (v: string) => void;
    onGender: (v: string) => void;
    onSelection: (v: string) => void;
    onAge: (v: string) => void;
    onSocial: (v: string) => void;
}

export default function MemberTable2026({ members, filters }: { members: Member2026[]; filters: TableFilters }) {
    const [status, setStatus] = useState('active');
    const { gov, gender, selection, age, social, onGov, onGender, onSelection, onAge, onSocial } = filters;

    const govs = useMemo(() => Array.from(new Set(members.map((m) => m.governorate_ar).filter(Boolean))).sort(), [members]);
    const facets = useMemo<DirectoryFacet<Member2026>[]>(() => [
        { key: 'gov', label: 'المحافظة', aliases: ['محافظة'], options: govs.map((g) => ({ value: g, label: g })), valueOf: (m) => m.governorate_ar },
        { key: 'gender', label: 'الجنس', options: [{ value: 'M', label: 'ذكر' }, { value: 'F', label: 'أنثى' }], valueOf: (m) => m.gender },
        { key: 'selection', label: 'طريقة التعيين', aliases: ['التعيين'], options: [{ value: 'انتخابات', label: 'انتخابات' }, { value: 'تعيين', label: 'تعيين' }], valueOf: (m) => m.selection_method },
        { key: 'age', label: 'الفئة العمرية', aliases: ['العمر'], options: Object.entries(AGE_LABEL).map(([value, label]) => ({ value, label })), valueOf: ageGroupOf },
        { key: 'social', label: 'التواصل الاجتماعي', aliases: ['الحسابات'], options: Object.entries(SOCIAL_LABEL).map(([value, label]) => ({ value, label })), valueOf: socialGroupOf },
    ], [govs]);

    // The chart's legend clicks own these five values, so the dialog is given
    // them instead of keeping a second copy that could disagree.
    const selectedFilters = useMemo<Record<string, string[]>>(
        () => Object.fromEntries(Object.entries({ gov, gender, selection, age, social })
            .filter(([, value]) => value !== 'all').map(([key, value]) => [key, [value]])),
        [gov, gender, selection, age, social],
    );

    const directory = useDirectory<Member2026>({
        items: members,
        searchText: memberSearchText,
        facets,
        filters: selectedFilters,
    });

    function changeSearch(next: SmartFilterValue) {
        directory.setQuery(next.search);
        onGov(next.filters.gov?.[0] ?? 'all');
        onGender(next.filters.gender?.[0] ?? 'all');
        onSelection(next.filters.selection?.[0] ?? 'all');
        onAge(next.filters.age?.[0] ?? 'all');
        onSocial(next.filters.social?.[0] ?? 'all');
    }

    const filtered = useMemo(
        () => directory.results.filter((m) => (m.status || 'active') === status),
        [directory.results, status],
    );

    const sitting = useMemo(() => members.filter((m) => (m.status || 'active') === 'active'), [members]);
    const counts = useMemo(() => {
        const c: Record<string, number> = { active: 0, resigned: 0, dead: 0, inactive: 0 };
        members.forEach((m) => { c[m.status || 'active'] = (c[m.status || 'active'] || 0) + 1; });
        return c;
    }, [members]);

    const progressive = useProgressiveList(filtered, {
        initial: 25,
        step: 40,
        resetKey: `${status}|${directory.query}|${gov}|${gender}|${selection}|${age}|${social}`,
    });

    return (
        <div className="space-y-6">
            <Card>
                <CardHeader className="flex flex-row flex-wrap gap-2 items-center justify-between">
                    <CardTitle aria-live="polite" aria-atomic="true">قائمة الأعضاء ({filtered.length})</CardTitle>
                    <div className="flex flex-wrap gap-2">
                        {Object.entries(STATUS_LABEL).map(([k, l]) => (
                            <FilterChip key={k} active={status === k} onClick={() => setStatus(k)}>{l} ({counts[k] || 0})</FilterChip>
                        ))}
                    </div>
                </CardHeader>
                <CardContent className="space-y-4">
                    <DirectorySmartSearch
                        facets={directory.searchFacets}
                        value={{ search: directory.query, filters: selectedFilters, sort: '' }}
                        onChange={changeSearch}
                        placeholder="ابحث بالاسم أو اختر تصفية..." ariaLabel="ابحث في قائمة الأعضاء"
                    />
                    {filtered.length === 0 ? (
                        <div className="rounded-lg border border-border py-10 text-center text-sm text-muted-foreground">
                            لا توجد نتائج
                        </div>
                    ) : (
                        <>
                        <ResponsiveTable
                            items={progressive.visibleItems}
                            getKey={(m) => m.member_number || m.name_ar}
                            mobileLabel="قائمة أعضاء مجلس الشعب"
                            renderMobileItem={(m) => (
                                <>
                                    <div className="flex items-start justify-between gap-2">
                                        <div className="min-w-0 flex-1">
                                            {m.member_number ? (
                                                <Link href={`/house/members/${m.member_number}`} className="text-sm font-bold text-primary hover:underline">
                                                    {m.name_ar}
                                                </Link>
                                            ) : (
                                                <span className="text-sm font-bold text-foreground">{m.name_ar}</span>
                                            )}
                                        </div>
                                        <Badge variant="outline" className="shrink-0 whitespace-nowrap">
                                            {m.selection_method || '—'}
                                        </Badge>
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                        {m.governorate_ar}{m.district ? ` · ${m.district}` : ''}{m.management_position ? ` — ${m.management_position}` : ''}
                                    </p>
                                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                                        <span className="tabular-nums">
                                            {m.gender === 'F' ? 'أنثى' : 'ذكر'}{m.birth_year ? ` · ${m.birth_year}` : ''}
                                        </span>
                                        {((m.facebook_url && m.facebook_url.trim()) || (m.twitter_url && m.twitter_url.trim())) && (
                                            <div className="-my-2.5 -me-2.5 flex shrink-0 items-center gap-1">
                                                {m.facebook_url && m.facebook_url.trim() && (
                                                    <a
                                                        href={m.facebook_url.trim()}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        title={`فيسبوك — ${m.name_ar}`}
                                                        aria-label={`صفحة فيسبوك للعضو ${m.name_ar}`}
                                                        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:text-primary hover:bg-muted transition"
                                                    >
                                                        <Facebook className="h-4 w-4" aria-hidden="true" />
                                                    </a>
                                                )}
                                                {m.twitter_url && m.twitter_url.trim() && (
                                                    <a
                                                        href={m.twitter_url.trim()}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        title={`إكس (تويتر) — ${m.name_ar}`}
                                                        aria-label={`حساب إكس (تويتر) للعضو ${m.name_ar}`}
                                                        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:text-primary hover:bg-muted transition"
                                                    >
                                                        <Twitter className="h-4 w-4" aria-hidden="true" />
                                                    </a>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                </>
                            )}
                            desktopHeader={
                                <TableRow>
                                    <TableHead className="text-start">الاسم</TableHead>
                                    <TableHead className="text-start">المحافظة</TableHead>
                                    <TableHead className="text-start">الجنس</TableHead>
                                    <TableHead className="text-start">سنة الميلاد</TableHead>
                                    <TableHead className="text-start">طريقة التعيين</TableHead>
                                    <TableHead className="text-start">التواصل الاجتماعي</TableHead>
                                </TableRow>
                            }
                            renderDesktopRow={(m) => (
                                <TableRow key={m.member_number || m.name_ar}>
                                    <TableCell className="font-medium">
                                        {m.member_number ? (
                                            <Link href={`/house/members/${m.member_number}`} className="text-primary underline underline-offset-2 hover:no-underline">
                                                {m.name_ar}
                                            </Link>
                                        ) : (
                                            m.name_ar
                                        )}
                                        {m.management_position ? ` — ${m.management_position}` : ''}
                                    </TableCell>
                                    <TableCell>{m.governorate_ar} {m.district ? `· ${m.district}` : ''}</TableCell>
                                    <TableCell>{m.gender === 'F' ? 'أنثى' : 'ذكر'}</TableCell>
                                    <TableCell className="tabular-nums">{m.birth_year}</TableCell>
                                    <TableCell><Badge variant="outline">{m.selection_method || '—'}</Badge></TableCell>
                                    <TableCell>
                                        {(m.facebook_url && m.facebook_url.trim()) || (m.twitter_url && m.twitter_url.trim()) ? (
                                            <div className="flex items-center gap-1">
                                                {m.facebook_url && m.facebook_url.trim() && (
                                                    <a
                                                        href={m.facebook_url.trim()}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        title={`فيسبوك — ${m.name_ar}`}
                                                        aria-label={`صفحة فيسبوك للعضو ${m.name_ar}`}
                                                        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:text-primary hover:bg-muted transition"
                                                    >
                                                        <Facebook className="h-4 w-4" aria-hidden="true" />
                                                    </a>
                                                )}
                                                {m.twitter_url && m.twitter_url.trim() && (
                                                    <a
                                                        href={m.twitter_url.trim()}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        title={`إكس (تويتر) — ${m.name_ar}`}
                                                        aria-label={`حساب إكس (تويتر) للعضو ${m.name_ar}`}
                                                        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:text-primary hover:bg-muted transition"
                                                    >
                                                        <Twitter className="h-4 w-4" aria-hidden="true" />
                                                    </a>
                                                )}
                                            </div>
                                        ) : (
                                            <span className="text-muted-foreground">—</span>
                                        )}
                                    </TableCell>
                                </TableRow>
                            )}
                        />
                        <ProgressiveListFooter
                            hasMore={progressive.hasMore}
                            remaining={progressive.remaining}
                            onShowMore={progressive.showMore}
                            sentinelRef={progressive.sentinelRef}
                        />
                        </>
                    )}
                </CardContent>
            </Card>

            {sitting.length > 0 && (
                <Accordion type="single">
                    <AccordionItem value="index">
                        <AccordionTrigger>
                            <h2 id="all-house-members-index-heading" className="min-w-0 flex-1 text-base font-bold">
                                فهرس جميع أعضاء مجلس الشعب 2026
                            </h2>
                            <span className="shrink-0 text-xs font-normal tabular-nums text-muted-foreground">
                                {memberCount(sitting.length)}
                            </span>
                        </AccordionTrigger>
                        <AccordionContent>
                            <ul className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm sm:grid-cols-2 lg:grid-cols-3 [&_a]:inline-block [&_a]:py-0.5 [&_a]:font-medium [&_a]:text-foreground [&_a]:underline-offset-4 [&_a:hover]:text-primary [&_a:hover]:underline [&_a:focus-visible]:outline-none [&_a:focus-visible]:ring-2 [&_a:focus-visible]:ring-ring">
                                {sitting.map((m) => {
                                    const label = m.governorate_ar ? `${m.name_ar} — ${m.governorate_ar}` : m.name_ar;
                                    return (
                                        <li key={m.member_number || m.name_ar}>
                                            {m.member_number ? (
                                                <Link href={`/house/members/${m.member_number}`}>
                                                    {label}
                                                </Link>
                                            ) : (
                                                <span className="inline-block py-0.5 font-medium text-foreground">
                                                    {label}
                                                </span>
                                            )}
                                        </li>
                                    );
                                })}
                            </ul>
                        </AccordionContent>
                    </AccordionItem>
                </Accordion>
            )}
        </div>
    );
}
