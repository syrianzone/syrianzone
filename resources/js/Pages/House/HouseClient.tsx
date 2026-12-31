import { useState, useEffect, useMemo, useId, useCallback } from 'react';
import { useTabList } from '@/Lib/useTabList';
import { HouseRow, PROVINCES, Mode } from './types';
import { formatArabicCount } from '@/Lib/arabicCount';
import { archiveFacets, fetchHouseData, isWinnerRow } from './data';
import { RotateCcw, ChartBar, Users, Sparkles } from 'lucide-react';
import { DirectorySearch } from '@/Components/directory/DirectorySearch';
import DirectoryLoadMore from '@/Components/directory/DirectoryLoadMore';
import { useDirectory } from '@/Components/directory/useDirectory';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/Components/ui/select';
import { PieChart, Pie, Cell, BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer } from 'recharts';

interface HouseClientProps {
    initialData: HouseRow[];
    initialHeaders: string[];
    initialMode: Mode;
}

/** Recharts defaults to #666 ticks and a white tooltip; follow the theme instead. */
const AXIS_TICK = { fill: 'hsl(var(--muted-foreground))', fontSize: 12 };
const TOOLTIP_STYLE = {
    contentStyle: {
        backgroundColor: 'hsl(var(--popover))',
        borderColor: 'hsl(var(--border))',
        color: 'hsl(var(--popover-foreground))',
        borderRadius: '8px',
    },
    itemStyle: { color: 'hsl(var(--popover-foreground))' },
    labelStyle: { color: 'hsl(var(--popover-foreground))' },
};

const COLORS = {
    male: '#556A4E',
    female: '#A73F46',
    maleDim: 'rgba(85, 106, 78, 0.3)',
    femaleDim: 'rgba(167, 63, 70, 0.3)'
};

/** The tab ids are the data's own `Mode` values, so one list drives both. */
const MODES = ['voters', 'candidates', 'winners', 'presidential'] as const;

const MODE_LABELS: Record<Mode, string> = {
    voters: 'الهيئات الناخبة',
    candidates: 'المرشحون',
    winners: 'الفائزون',
    presidential: 'الثلث الرئاسي',
};

/** Same ordering as `localeCompare(…, 'ar')`, without building a collator per comparison. */
const AR_COLLATOR = new Intl.Collator('ar');

/** A province's voter list runs to thousands of rows; render them a page at a time. */
const PAGE_SIZE = 200;

/** Module-level so the hook's memo sees one stable function. */
const houseSearchText = (row: HouseRow) => `${row.__nameNorm} ${row.__placeNorm}`;

/** The charts' numbers for screen readers; the SVG charts are hidden from them. */
function ChartTable({ caption, rows }: { caption: string; rows: { name: string; value: number }[] }) {
    return (
        <div className="sr-only"><table>
            <caption>{caption}</caption>
            <thead>
                <tr>
                    <th scope="col">الفئة</th>
                    <th scope="col">العدد</th>
                </tr>
            </thead>
            <tbody>
                {rows.map(row => (
                    <tr key={row.name}>
                        <th scope="row">{row.name}</th>
                        <td>{row.value}</td>
                    </tr>
                ))}
            </tbody>
        </table></div>
    );
}

export default function HouseClient({ initialData, initialHeaders, initialMode }: HouseClientProps) {
    const [mode, setMode] = useState<Mode>(initialMode);
    const tabs = useTabList({ ids: MODES, active: mode, onChange: setMode });
    const fieldId = useId();
    const [province, setProvince] = useState('damascus');
    const [data, setData] = useState<HouseRow[]>(initialData);
    const [headers, setHeaders] = useState<string[]>(initialHeaders);
    const [loading, setLoading] = useState(initialData.length === 0);
    const [loadError, setLoadError] = useState<string | null>(null);

    const facets = useMemo(() => archiveFacets(mode), [mode]);

    const [sortColumn, setSortColumn] = useState('Name'); // or 'الاسم'
    const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('asc');

    const compareRows = useCallback((a: HouseRow, b: HouseRow) => {
        const aVal = a[sortColumn];
        const bVal = b[sortColumn];

        if (!aVal && !bVal) return 0;
        if (!aVal) return 1;
        if (!bVal) return -1;

        let res = 0;
        if (sortColumn.includes('Year') || sortColumn.includes('Age') || sortColumn === 'سنة الميلاد') {
            const aNum = Number(aVal.replace(/\D/g, '')) || 0;
            const bNum = Number(bVal.replace(/\D/g, '')) || 0;
            res = aNum - bNum;
        } else {
            res = AR_COLLATOR.compare(String(aVal), String(bVal));
        }
        return sortDirection === 'asc' ? res : -res;
    }, [sortColumn, sortDirection]);

    const directory = useDirectory<HouseRow>({
        items: data,
        searchText: houseSearchText,
        facets,
        sort: sortColumn ? compareRows : undefined,
        pageSize: PAGE_SIZE,
    });
    const sexFilter = directory.filters.sex?.[0] ?? '';
    const ageFilter = directory.filters.age?.[0] ?? '';
    const appealFilter = directory.filters.appeal?.[0] ?? '';
    const resultFilter = directory.filters.result?.[0] ?? '';
    const districtFilter = directory.filters.district?.[0] ?? 'all';

    const setFacet = (key: string, value: string) => {
        const next = { ...directory.filters };
        if (value) next[key] = [value];
        else delete next[key];
        directory.setFilters(next);
    };

    useEffect(() => {

        let active = true;
        const controller = new AbortController();
        const fetchData = async () => {
            setLoading(true);
            setLoadError(null);
            try {
                const res = await fetchHouseData(mode, province, controller.signal);
                if (active) {
                    setData(res.rows);
                    setHeaders(res.headers);
                    if (res.rows.length === 0) {
                        setLoadError('تعذّر تحميل البيانات (المصدر فارغ أو غير متاح). حاول مجدداً لاحقاً.');
                    }
                }
            } catch (err) {
                console.error(err);
                if (active) setLoadError('تعذّر تحميل البيانات. تحقق من الاتصال وحاول مجدداً.');
            } finally {
                if (active) setLoading(false);
            }
        };

        if (mode === initialMode && province === 'damascus' && data === initialData && data.length > 0) {
        } else {
            fetchData();
        }

        return () => {
            active = false;
            controller.abort();
        };
    }, [mode, province]);

    const districts = useMemo(() => {
        if (mode !== 'winners') return [];
        const key = 'Electoral District (الدائرة الانتخابية)';
        const d = new Set(data.map(r => r[key]).filter(Boolean));
        return Array.from(d).sort();
    }, [data, mode]);

    const filteredData = directory.results;

    // The directory filters and sorts; `visible` is the rendered page of it.
    const sortedData = directory.results;

    const stats = useMemo(() => {
        const total = filteredData.length;
        const male = filteredData.filter(r => r.__sexNorm === 'ذكر').length;
        const female = filteredData.filter(r => r.__sexNorm === 'أنثى').length;
        const appealed = filteredData.filter(r => r.__appealStatus === 'مطعون').length;

        const ageGroups = {
            lt30: filteredData.filter(r => r.__ageGroup === 'lt30').length,
            '30s': filteredData.filter(r => r.__ageGroup === '30s').length,
            '40s': filteredData.filter(r => r.__ageGroup === '40s').length,
            '50s': filteredData.filter(r => r.__ageGroup === '50s').length,
            '60p': filteredData.filter(r => r.__ageGroup === '60p').length,
        };

        return { total, male, female, appealed, ageGroups };
    }, [filteredData]);

    // Until a sheet has been read its numbers are unknown, not zero.
    const loaded = !loading && !loadError;
    const failed = !loading && loadError !== null;
    const count = (n: number) => (loaded ? n : '—');
    const share = (n: number) => (loaded ? `${stats.total > 0 ? ((n / stats.total) * 100).toFixed(1) : '0.0'}%` : '\u00a0');

    const sexChartData = [
        { name: 'ذكر', value: stats.male },
        { name: 'أنثى', value: stats.female }
    ];

    const ageChartData = [
        { name: '<30', value: stats.ageGroups.lt30 },
        { name: '30-39', value: stats.ageGroups['30s'] },
        { name: '40-49', value: stats.ageGroups['40s'] },
        { name: '50-59', value: stats.ageGroups['50s'] },
        { name: '60+', value: stats.ageGroups['60p'] }
    ];

    const handleSort = (col: string) => {
        if (sortColumn === col) {
            setSortDirection(prev => prev === 'asc' ? 'desc' : 'asc');
        } else {
            setSortColumn(col);
            setSortDirection('asc');
        }
    };

    const resetFilters = () => {
        directory.clear();
        if (mode === 'voters') setProvince('damascus');
    };

    const displayColumns = useMemo(() => {
        const blacklist = ['__nameNorm', '__placeNorm', '__sexNorm', '__ageGroup', '__appealStatus', 'أسماء جديدة', 'الفائزين'];
        if (mode !== 'candidates') {
            // For non-candidates, maybe hide result?
        }
        return headers.filter(h => !blacklist.includes(h) && (
            // Heuristic to hide empty cols
            filteredData.some(r => r[h] && r[h].trim())
        ));
    }, [headers, filteredData, mode]);

    const newNames = useMemo(() => {
        if (mode !== 'voters') return [];
        const newNamesKey = headers.find(k => k.includes('أسماء جديدة'));
        if (!newNamesKey) return [];

        return filteredData.flatMap(r => {
            const val = r[newNamesKey];
            return val ? val.split(/[,،]+/).map(s => s.trim()).filter(Boolean) : [];
        });
    }, [filteredData, headers, mode]);

    return (
        <div className="space-y-6">
            <div className="flex flex-col items-center mb-8">
                <h2 className="text-3xl font-bold mb-2 text-foreground">المجلس التشريعي</h2>
                <p className="text-muted-foreground mb-6 text-center max-w-2xl">
                    {mode === 'candidates' ? 'المرشحون لانتخابات المجلس التشريعي، يمكن التصفية والبحث' :
                        mode === 'winners' ? 'الفائزون في انتخابات المجلس التشريعي' :
                            mode === 'presidential' ? 'الثلث الرئاسي: الأعضاء المعينون في المجلس التشريعي، يمكن التصفية والبحث وعرض إحصاءات' :
                                'أعضاء الهيئات الناخبة للمجلس التشريعي، يمكن التصفية والبحث وعرض إحصاءات'}
                </p>

                <div {...tabs.tabListProps} className="flex bg-muted p-1 rounded-lg">
                    {MODES.map(id => (
                        <button
                            key={id}
                            type="button"
                            {...tabs.tabProps(id)}
                            className={`px-6 py-2 rounded-md text-sm font-medium transition-all ${mode === id
                                ? 'bg-card shadow text-primary'
                                : 'text-muted-foreground hover:text-foreground'
                                }`}
                        >
                            {MODE_LABELS[id]}
                        </button>
                    ))}
                </div>
            </div>

            <div {...tabs.panelProps(mode)} className="space-y-6">
            <div className="bg-warning/10 border-e-4 border-warning p-4 rounded-s shadow-sm">
                <p className="text-sm text-warning">
                    هذه مبادرة فردية غير حكومية. البيانات مجمعة من موقع اللجنة العليا للانتخابات:
                    <a href="https://hcepa.gov.sy" target="_blank" rel="noopener noreferrer" className="underline me-1 font-bold hover:opacity-80">hcepa.gov.sy</a>
                </p>
            </div>

            <div className="bg-card p-4 rounded-lg shadow-sm border border-border">
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                    {/* Province Selector (Voters/Winners). Presidential is a single national list. */}
                    {(mode === 'voters' || mode === 'winners') && (
                        <div>
                            <label htmlFor={`${fieldId}-place`} className="block text-xs font-medium text-muted-foreground mb-1">
                                {mode === 'winners' ? 'الدائرة الانتخابية' : 'المحافظة'}
                            </label>
                            {mode === 'winners' ? (
                                <Select
                                    value={districtFilter || 'all'}
                                    onValueChange={(value) => setFacet('district', value === 'all' ? '' : value)}
                                >
                                    <SelectTrigger id={`${fieldId}-place`} className="h-10 w-full bg-muted/50">
                                        <SelectValue placeholder="الكل" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">الكل</SelectItem>
                                        {districts.map((d) => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            ) : (
                                <Select value={province} onValueChange={setProvince}>
                                    <SelectTrigger id={`${fieldId}-place`} className="h-10 w-full bg-muted/50">
                                        <SelectValue />
                                    </SelectTrigger>
                                    <SelectContent>
                                        {PROVINCES.map((p) => <SelectItem key={p.key} value={p.key}>{p.label}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                            )}
                        </div>
                    )}

                    <div className={mode === 'candidates' ? "md:col-span-2" : "md:col-span-1"}>
                        <span aria-hidden="true" className="block text-xs font-medium text-muted-foreground mb-1">بحث</span>
                        <DirectorySearch
                            value={directory.query}
                            onChange={directory.setQuery}
                            placeholder="ابحث بالاسم..."
                            ariaLabel="ابحث بالاسم"
                        />
                    </div>

                    <div className="md:col-span-2 grid grid-cols-2 md:grid-cols-4 gap-3">
                        <div>
                            <label htmlFor={`${fieldId}-sex`} className="block text-xs font-medium text-muted-foreground mb-1">الجنس</label>
                            <Select value={sexFilter || '__all__'} onValueChange={(value) => setFacet('sex', value === '__all__' ? '' : value)}>
                                <SelectTrigger id={`${fieldId}-sex`} className="h-10 w-full bg-muted/50">
                                    <SelectValue placeholder="الكل" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="__all__">الكل</SelectItem>
                                    <SelectItem value="ذكر">ذكر</SelectItem>
                                    <SelectItem value="أنثى">أنثى</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>
                        <div>
                            <label htmlFor={`${fieldId}-age`} className="block text-xs font-medium text-muted-foreground mb-1">العمر</label>
                            <Select value={ageFilter || '__all__'} onValueChange={(value) => setFacet('age', value === '__all__' ? '' : value)}>
                                <SelectTrigger id={`${fieldId}-age`} className="h-10 w-full bg-muted/50">
                                    <SelectValue placeholder="الكل" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="__all__">الكل</SelectItem>
                                    <SelectItem value="lt30">أقل من 30</SelectItem>
                                    <SelectItem value="30s">30-39</SelectItem>
                                    <SelectItem value="40s">40-49</SelectItem>
                                    <SelectItem value="50s">50-59</SelectItem>
                                    <SelectItem value="60p">+60</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {mode === 'voters' && (
                            <div>
                                <label htmlFor={`${fieldId}-appeal`} className="block text-xs font-medium text-muted-foreground mb-1">حالة الطعن</label>
                                <Select value={appealFilter || '__all__'} onValueChange={(value) => setFacet('appeal', value === '__all__' ? '' : value)}>
                                    <SelectTrigger id={`${fieldId}-appeal`} className="h-10 w-full bg-muted/50">
                                        <SelectValue placeholder="الكل" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="__all__">الكل</SelectItem>
                                        <SelectItem value="appealed">مطعون</SelectItem>
                                        <SelectItem value="notAppealed">سليم</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        )}

                        {mode === 'candidates' && (
                            <div>
                                <label htmlFor={`${fieldId}-result`} className="block text-xs font-medium text-muted-foreground mb-1">النتيجة</label>
                                <Select value={resultFilter || '__all__'} onValueChange={(value) => setFacet('result', value === '__all__' ? '' : value)}>
                                    <SelectTrigger id={`${fieldId}-result`} className="h-10 w-full bg-muted/50">
                                        <SelectValue placeholder="الكل" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="__all__">الكل</SelectItem>
                                        <SelectItem value="winner">فائز</SelectItem>
                                        <SelectItem value="notWinner">غير فائز</SelectItem>
                                    </SelectContent>
                                </Select>
                            </div>
                        )}

                        <div className="flex items-end">
                            <button
                                onClick={resetFilters}
                                aria-label="إعادة ضبط التصفية"
                                className="w-full h-10 flex items-center justify-center gap-2 bg-muted hover:bg-accent text-muted-foreground rounded-md transition border border-border"
                            >
                                <RotateCcw className="h-4 w-4" />
                            </button>
                        </div>
                    </div>
                </div>
            </div>

            {!failed && (mode === 'voters' || mode === 'winners' || mode === 'presidential') && (
                <div className={`grid gap-4 ${mode === 'voters' ? 'grid-cols-2 md:grid-cols-4' : 'grid-cols-3'}`}>
                    <div className="bg-card p-4 rounded-lg shadow-sm border border-border text-center">
                        <div className="text-xs text-muted-foreground mb-1">الإجمالي</div>
                        <div className="text-2xl font-bold text-primary">{count(stats.total)}</div>
                    </div>
                    <div className="bg-card p-4 rounded-lg shadow-sm border border-border text-center">
                        <div className="text-xs text-muted-foreground mb-1">ذكور</div>
                        <div className="text-2xl font-bold text-foreground">{count(stats.male)}</div>
                        <div className="text-xs text-muted-foreground">{share(stats.male)}</div>
                    </div>
                    <div className="bg-card p-4 rounded-lg shadow-sm border border-border text-center">
                        <div className="text-xs text-muted-foreground mb-1">إناث</div>
                        <div className="text-2xl font-bold text-foreground">{count(stats.female)}</div>
                        <div className="text-xs text-muted-foreground">{share(stats.female)}</div>
                    </div>
                    {mode === 'voters' && (
                        <div className="bg-card p-4 rounded-lg shadow-sm border border-border text-center">
                            <div className="text-xs text-muted-foreground mb-1">مطعونين</div>
                            <div className="text-2xl font-bold text-destructive">{count(stats.appealed)}</div>
                            <div className="text-xs text-muted-foreground">{share(stats.appealed)}</div>
                        </div>
                    )}
                </div>
            )}

            {!failed && (mode === 'voters' || mode === 'winners' || mode === 'presidential') && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="bg-card p-6 rounded-lg shadow-sm border border-border flex flex-col items-center">
                        <h3 className="text-sm font-semibold mb-4 text-foreground flex items-center gap-2">
                            <Users className="h-4 w-4" /> توزيع الجنس
                        </h3>
                        {loaded && <ChartTable caption="توزيع الجنس" rows={sexChartData} />}
                        <div className={`w-48 ${loaded ? '' : 'invisible'}`} aria-hidden="true">
                            <ResponsiveContainer width="100%" height={192}>
                                <PieChart accessibilityLayer={false}>
                                    <Pie
                                        rootTabIndex={-1}
                                        data={sexChartData}
                                        cx="50%"
                                        cy="50%"
                                        innerRadius={60}
                                        outerRadius={90}
                                        dataKey="value"
                                        stroke="none"
                                    >
                                        {sexChartData.map((entry, index) => (
                                            <Cell key={entry.name} fill={index === 0 ? COLORS.male : COLORS.female} />
                                        ))}
                                    </Pie>
                                    <Tooltip {...TOOLTIP_STYLE} />
                                    <Legend wrapperStyle={{ color: 'hsl(var(--foreground))' }} />
                                </PieChart>
                            </ResponsiveContainer>
                        </div>
                    </div>
                    <div className="bg-card p-6 rounded-lg shadow-sm border border-border flex flex-col items-center">
                        <h3 className="text-sm font-semibold mb-4 text-foreground flex items-center gap-2">
                            <ChartBar className="h-4 w-4" /> توزيع الأعمار
                        </h3>
                        {loaded && <ChartTable caption="توزيع الأعمار" rows={ageChartData} />}
                        <div className={`w-full h-48 ${loaded ? '' : 'invisible'}`} aria-hidden="true">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={ageChartData} accessibilityLayer={false}>
                                    <XAxis dataKey="name" tick={AXIS_TICK} stroke="hsl(var(--border))" />
                                    <YAxis tick={AXIS_TICK} stroke="hsl(var(--border))" />
                                    <Tooltip {...TOOLTIP_STYLE} cursor={{ fill: 'hsl(var(--muted))' }} />
                                    <Bar
                                        dataKey="value"
                                        fill={sexFilter === 'أنثى' ? COLORS.female : COLORS.male}
                                        radius={[4, 4, 0, 0]}
                                    />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </div>
                </div>
            )}

            {loaded && newNames.length > 0 && (
                <div className="bg-primary/5 border border-primary/20 rounded-lg p-6">
                    <h3 className="text-lg font-bold text-primary mb-2 flex items-center gap-2">
                        <Sparkles className="h-5 w-5" /> أسماء جديدة
                    </h3>
                    <p className="text-sm text-muted-foreground mb-4">
                        وردت في القوائم النهائية ولكنها لم تظهر في القوائم الأولية ({newNames.length})
                    </p>
                    <div className="bg-card rounded border border-border max-h-60 overflow-y-auto">
                        <table className="min-w-full divide-y divide-border">
                            <tbody className="divide-y divide-border text-sm">
                                {newNames.map((name, i) => (
                                    <tr key={i}><td className="px-4 py-2 text-foreground">{name}</td></tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            )}

            <div aria-busy={loading} className={`bg-card rounded-lg shadow-sm border border-border overflow-hidden ${loading ? 'opacity-50 pointer-events-none' : ''}`}>
                <div className="px-6 py-4 border-b border-border bg-muted/50 flex justify-between items-center">
                    <div>
                        <h3 className="font-bold text-foreground">القائمة الرئيسية</h3>
                        <p role="status" className="text-xs text-muted-foreground mt-1">
                            {loaded ? `عرض ${formatArabicCount(sortedData.length, { one: 'سجل واحد', two: 'سجلين', few: 'سجلات', many: 'سجلاً', hundred: 'سجل' })}` : '\u00a0'}
                        </p>
                    </div>
                    <div role="status" className="text-sm text-muted-foreground font-medium">{loading ? 'جارٍ التحميل…' : ''}</div>
                </div>

                {loadError && sortedData.length === 0 && !loading && (
                    <div role="alert" className="px-6 py-4 bg-destructive/10 border-b border-destructive/30 text-destructive text-sm flex items-center justify-between gap-3">
                        <span>{loadError}</span>
                        <button onClick={() => window.location.reload()} className="underline font-bold">إعادة المحاولة</button>
                    </div>
                )}

                <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-border">
                        <thead className="bg-muted">
                            <tr>
                                {displayColumns.map(col => (
                                    <th
                                        key={col}
                                        scope="col"
                                        aria-sort={sortColumn === col ? (sortDirection === 'asc' ? 'ascending' : 'descending') : undefined}
                                        className="p-0 text-xs font-medium text-muted-foreground uppercase tracking-wider transition select-none"
                                    >
                                        <button
                                            type="button"
                                            onClick={() => handleSort(col)}
                                            className="flex w-full items-center gap-1 px-6 py-3 text-start hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                                        >
                                            {col}
                                            {sortColumn === col && (
                                                <span aria-hidden="true" className="text-primary">{sortDirection === 'asc' ? '▲' : '▼'}</span>
                                            )}
                                        </button>
                                    </th>
                                ))}
                            </tr>
                        </thead>
                        <tbody className="bg-card divide-y divide-border">
                            {sortedData.length > 0 ? (
                                directory.visible.map((row, idx) => {
                                    const isAppealed = row.__appealStatus === 'مطعون';
                                    const isWinner = isWinnerRow(row);

                                    return (
                                        <tr
                                            key={idx}
                                            className={`
                                                transition hover:bg-muted/50
                                                ${isAppealed ? 'bg-destructive/10 hover:bg-destructive/20' : ''}
                                                ${isWinner ? 'bg-primary/10 hover:bg-primary/20' : ''}
                                            `}
                                        >
                                            {displayColumns.map(col => (
                                                <td key={col} className="px-6 py-4 text-sm text-foreground whitespace-nowrap">
                                                    {row[col]}
                                                </td>
                                            ))}
                                        </tr>
                                    );
                                })
                            ) : loaded && (
                                <tr>
                                    <td colSpan={displayColumns.length} className="px-6 py-12 text-center text-muted-foreground">
                                        لا توجد بيانات مطابقة لبحثك أو خيارات التصفية
                                    </td>
                                </tr>
                            )}
                        </tbody>
                    </table>
                </div>
                {loaded && directory.hasMore && (
                    <DirectoryLoadMore
                        onClick={directory.loadMore}
                        label={`عرض المزيد (${directory.shown} من ${directory.total})`}
                        className="mt-6 pb-6"
                    />
                )}
            </div>
            </div>
        </div>
    );
}
